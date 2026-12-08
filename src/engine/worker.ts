// シミュレーションWorker — UIスレッドとの境界（game-ui/game-core仕様）。
// 上り: コマンド（検証はエンジン内）。下り: 差分スナップショット。トレースはオンデマンド。
import { createEngine, type Engine, type TraceRequest } from './engine';
import { civilFromDays } from './clock/date';
import { runTickBatch,runHourBatch } from './core/tickBatch';
import {commitTacticalOrders,canCommitTacticalOrders} from './core/tacticalOrders';
import { previewTemplate } from './military/templateStats';
import {previewMovement} from './military/movementPreview';
import {diagnoseGarrisonRoutes} from './military/garrisonRouteDiagnostics';
import type { Pack } from './scenario/types';

let engine: Engine | null = null;
let pack: Pack | null = null;
let playerSeq = 1;

function resumePlayerSequence(engine: Engine): number {
  let last = engine.world.commandWatermarks.player ?? 0;
  for (const command of engine.world.runtime.commandsSinceLastTick) {
    if (command.issuer === 'player') last = Math.max(last, command.seq);
  }
  // Exhaustion must not turn an already successful load into a failed RPC.
  // The command handler rejects an unsafe next number before enqueuing.
  return last + 1;
}

const post = (msg: unknown, transfer?: Transferable[]): void => {
  (self as unknown as Worker).postMessage(msg, transfer ?? []);
};

async function postSnapshot(sinceAlertId: number): Promise<void> {
  if (!engine) return;
  post({ type: 'snapshot', snap: engine.getUiSnapshot(sinceAlertId), appliedPlayerCommands: 0 });
}

self.onmessage = async (ev: MessageEvent) => {
  const msg = ev.data as Record<string, any>;
  const reply = (data: Record<string, unknown>, transfer?: Transferable[]) => post({ ...data, requestId: msg.requestId }, transfer);
  try {
    switch (msg.type) {
      case 'initPack': {
        // パックはメインスレッドで検証済み（http: fetch+checksum / file: 静的インポート）
        pack = msg.pack as Pack;
        // The playable pack is benchmarked; protect each committed day.
        engine = createEngine(pack, { ...msg.opts, atomicTicks: true });
        playerSeq = 1;
        await postSnapshot(0);
        reply({ type: 'ready', meta: engine.getUiMeta() });
        break;
      }
      case 'command': {
        if (!engine) return;
        if (!Number.isSafeInteger(playerSeq)) throw new Error('player sequence exhausted');
        engine.queuePlayerCommand(playerSeq++, msg.cmdType, msg.p);
        break;
      }
      case 'applyTacticalOrders': {
        if(!engine)throw new Error('Engine not initialized');
        let appliedPlayerCommands=0,error:string|undefined;
        try{
          if(!msg.deferMixed||canCommitTacticalOrders(engine.world))appliedPlayerCommands=commitTacticalOrders(engine.world);
        }catch(err){error=String(err);}
        post({type:'snapshot',snap:engine.getUiSnapshot(msg.sinceAlertId??0),stepComplete:true,completedTicks:0,appliedPlayerCommands,error});
        break;
      }
      case 'stepHour':
      case 'stepHours': {
        if(!engine)throw new Error('Engine not initialized');
        const result=runHourBatch(engine,msg.type==='stepHour'?1:msg.hours);
        let warning:string|undefined;
        if(!result.error&&result.completedTicks>0&&civilFromDays(engine.world.epochDays+engine.world.tick).d===1&&pack){
          try{
            const buf=engine.serialize();
            post({type:'autosave',buf,tick:engine.world.tick,dateStr:engine.getUiSnapshot(0).dateStr},[buf.buffer as ArrayBuffer]);
          }catch(error){warning='Autosave failed: '+String(error);}
        }
        post({type:'snapshot',snap:engine.getUiSnapshot(msg.sinceAlertId??0),stepComplete:true,...result,warning});
        break;
      }
      case 'step': {
        if (!engine) throw new Error('Engine not initialized');
        const result = runTickBatch(engine, msg.ticks === undefined ? 1 : msg.ticks);
        // A failed day is rolled back; earlier days remain committed.
        // Always acknowledge the step with the committed snapshot and count.
        let warning: string | undefined;
        const day = civilFromDays(engine.world.epochDays + engine.world.tick).d;
        if (!result.error && result.completedTicks > 0 && day === 1 && pack) {
          try {
            const buf = engine.serialize();
            post({ type: 'autosave', buf, tick: engine.world.tick, dateStr: engine.getUiSnapshot(0).dateStr }, [buf.buffer as ArrayBuffer]);
          } catch (error) {
            warning = 'Autosave failed: ' + String(error);
          }
        }
        post({ type: 'snapshot', snap: engine.getUiSnapshot(msg.sinceAlertId ?? 0),
          stepComplete: true, ...result, warning });
        break;
      }
      case 'snapshot': {
        await postSnapshot(msg.sinceAlertId ?? 0);
        break;
      }
      case 'save': {
        if (!engine) return;
        if (engine.world.runtime.commandsSinceLastTick.some(c => c.issuer === 'player')) throw new Error('Apply pending orders before saving');
        const buf = engine.serialize();
        reply({ type: 'saved', buf, tick: engine.world.tick, dateStr: engine.getUiSnapshot(0).dateStr }, [buf.buffer as ArrayBuffer]);
        break;
      }
      case 'load': {
        if (!engine || !pack) return;
        if (engine.world.runtime.commandsSinceLastTick.some(c => c.issuer === 'player')) throw new Error('Apply pending orders before loading');
        const r = engine.loadFrom(msg.buf);
        if (r.ok) {
          playerSeq = resumePlayerSequence(engine);
          reply({ type: 'loaded', ok: true, meta: engine.getUiMeta(), snap: engine.getUiSnapshot(0), pendingPlayerCommands: engine.world.runtime.commandsSinceLastTick.filter(c => c.issuer === 'player').length });
        } else {
          reply({ type: 'loaded', ok: false, violations: r.violations });
        }
        break;
      }
      case 'diagnoseGarrison': {
        if (!engine) throw new Error('Engine not initialized');
        const result=diagnoseGarrisonRoutes(engine.world,msg.orderId as number,engine.world.playerCountry);
        if(!result)throw new Error('Garrison order not found or not owned by player');
        reply({type:'garrisonDiagnosis',result});
        break;
      }
      case 'previewTemplate': {
        if (!engine) throw new Error('Engine not initialized');
        reply({ type: 'templatePreview', result: previewTemplate(msg.composition) });
        break;
      }
      case 'movementPreview': {
        if(!engine)throw new Error('Engine not initialized');
        reply({type:'movementPreviewResult',result:previewMovement(engine.world,msg.units,msg.target,msg.synchronized===true,msg.specialMode)});
        break;
      }
      case 'trace': {
        if (!engine) return;
        const result = engine.trace(msg.req as TraceRequest);
        reply({ type: 'traceResult', req: msg.req, result });
        break;
      }
      case 'aiLog': {
        // 開発者モード: AI判断ログの照会（ai-system仕様）
        if (!engine) return;
        const logs = engine.world.runtime.decisionLog[String(msg.country)] ?? [];
        reply({ type: 'aiLog', country: msg.country, logs });
        break;
      }
      default:
        reply({ type: 'error', message: 'unknown message type: ' + msg.type });
    }
  } catch (err: any) {
    reply({ type: 'error', message: String(err?.message ?? err), violations: err?.violations ?? undefined, stepFatal: msg.type === 'step' || msg.type === 'stepHour' || msg.type === 'stepHours' || msg.type === 'applyTacticalOrders' });
  }
};

export {};
