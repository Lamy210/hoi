# Design

Client posts existing command and applyTacticalOrders in FIFO order; the existing in-flight barrier and atomic engine validation remain authoritative. No new command semantics or save format. Running mode queues only. An in-flight step or mixed engine queue may leave the order pending; existing explicit apply/day controls remain available. No automatic retry, no optimistic success. Explicit destination dropdown/confirm remains queued for compatibility. Further UI feedback and waypoint-specific preview remain follow-ups.
