/** The words that the flow chart library says itself: its buttons and its help for screen readers. */
import { m } from '#paraglide/messages.js';

const DIRECTIONS: Record<string, () => string> = {
	up: m.forkFlowUp,
	down: m.forkFlowDown,
	left: m.forkFlowLeft,
	right: m.forkFlowRight
};

export const flowWords = () => ({
	'node.a11yDescription.default': m.forkFlowNode(),
	'node.a11yDescription.keyboardDisabled': m.forkFlowNodeMove(),
	'node.a11yDescription.ariaLiveMessage': (move: { direction: string; x: number; y: number }) =>
		m.forkFlowMoved({ ...move, direction: DIRECTIONS[move.direction]?.() ?? move.direction }),
	'edge.a11yDescription.default': m.forkFlowEdge(),
	'controls.ariaLabel': m.forkFlowControls(),
	'controls.zoomIn.ariaLabel': m.forkFlowZoomIn(),
	'controls.zoomOut.ariaLabel': m.forkFlowZoomOut(),
	'controls.fitView.ariaLabel': m.forkFlowFit(),
	'controls.interactive.ariaLabel': m.forkFlowLock(),
	'minimap.ariaLabel': m.forkFlowMap(),
	'handle.ariaLabel': m.forkFlowHandle()
});
