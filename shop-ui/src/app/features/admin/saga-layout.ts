import { SagaStats } from '../../core/services/dashboard.service';

// The saga as a drawing: a band of orders running through the steps, as wide as there are orders, and the lane that
// takes the failed ones back to "Cancelled". Pure geometry, in pixels, so that it can be tested.

export type StepKey = 'placed' | 'stockReserved' | 'paid' | 'confirmed'
  | 'stockRejected' | 'paymentFailed' | 'stockReleased' | 'refunded' | 'cancelled';

export interface FlowStep {
  key: StepKey;
  /** where the label's corner is; align end: its right corner */
  x: number;
  y: number;
  align: 'start' | 'end';
}

export interface FlowLine {
  kind: 'main' | 'back';
  path: string;
  /** 0: nobody took it; drawn as a thin line, because the way exists */
  width: number;
}

export interface FlowLayout {
  width: number;
  height: number;
  steps: FlowStep[];
  lines: FlowLine[];
  /** small arrows that say which way the lane runs */
  arrows: string[];
}

export const NARROW = 640;
const BAND = 52;
const LANE_MAX = 28;

// along the saga, 0 to 1
const MAIN: [StepKey, number][] = [['placed', 0], ['stockReserved', 1 / 3], ['paid', 2 / 3], ['confirmed', 1]];
const BACK: [StepKey, number][] = [['cancelled', 0], ['refunded', 0.2], ['stockReleased', 0.4], ['paymentFailed', 0.6]];
const REJECTED_AT = 0.29;
const FAILED_AT = 0.62;

/** Orders as pixels: in proportion to the orders placed, and never invisible. */
export function thickness(orders: number, placed: number): number {
  if (!(orders > 0)) return 0;
  return Math.max(2, Math.min(1, orders / Math.max(placed, 1)) * BAND);
}

export function sagaLayout(stats: SagaStats, width: number): FlowLayout {
  return width < NARROW ? vertical(stats, width) : horizontal(stats, width);
}

function lines(stats: SagaStats, at: (along: number) => number, band: number, lane: number,
               line: (from: number, to: number, across: number) => string,
               leave: (start: number, along: number, from: number, back: number) => string): FlowLine[] {
  const { steps, branches } = stats;
  const placed = steps.placed;
  const size = (orders: number) => thickness(orders, placed);
  const main = [steps.stockReserved, steps.paid, steps.confirmed].map((orders, i): FlowLine => ({
    kind: 'main', width: size(orders), path: line(at(MAIN[i][1]), at(MAIN[i + 1][1]), band + size(orders) / 2)
  }));
  const back = (orders: number) => Math.min(LANE_MAX, size(orders));
  const all = branches.paymentFailed + branches.stockRejected;
  return [
    ...main,
    // the failed ones run beside those that go on, then leave
    {
      kind: 'back', width: back(branches.stockRejected),
      path: leave(at(0), at(REJECTED_AT), band + size(steps.stockReserved) + back(branches.stockRejected) / 2, lane)
    },
    {
      kind: 'back', width: back(branches.paymentFailed),
      path: leave(at(1 / 3), at(FAILED_AT), band + size(steps.paid) + back(branches.paymentFailed) / 2, lane)
    },
    { kind: 'back', width: back(branches.paymentFailed), path: line(at(FAILED_AT) - 16, at(REJECTED_AT) - 16, lane) },
    { kind: 'back', width: back(all), path: line(at(REJECTED_AT) - 16, at(0), lane) }
  ];
}

const r = (value: number) => Math.round(value * 10) / 10;

function horizontal(stats: SagaStats, width: number): FlowLayout {
  const at = (along: number) => along * width;
  const band = 58;
  const lane = 200;
  return {
    width,
    height: 268,
    lines: lines(stats, at, band, lane,
      (from, to, y) => `M${r(from)} ${r(y)}H${r(to)}`,
      (start, x, y, back) => `M${r(start)} ${r(y)}H${r(x - 40)}C${r(x)} ${r(y)} ${r(x)} ${r(y)} ${r(x)} ${r(y + 40)}`
        + `V${r(back - 24)}Q${r(x)} ${r(back)} ${r(x - 24)} ${r(back)}`),
    steps: [
      ...MAIN.map(([key, along]): FlowStep => ({ key, x: at(along), y: 0, align: along === 1 ? 'end' : 'start' })),
      { key: 'stockRejected', x: at(REJECTED_AT) + 28, y: 134, align: 'start' },
      ...BACK.map(([key, along]): FlowStep => ({ key, x: at(along), y: 222, align: 'start' }))
    ],
    arrows: [0.1, 0.5].map(along => `M${r(at(along) + 4)} ${lane - 22}l-5 5l5 5`)
  };
}

// top to bottom on the left; the lane goes back up on the right
function vertical(stats: SagaStats, width: number): FlowLayout {
  const height = 560;
  const at = (along: number) => 4 + along * (height - 56);
  const lane = width - 14;
  return {
    width,
    height,
    lines: lines(stats, at, 0, lane,
      (from, to, x) => `M${r(x)} ${r(from)}V${r(to)}`,
      (start, y, x, back) => `M${r(x)} ${r(start)}V${r(y - 24)}Q${r(x)} ${r(y)} ${r(x + 24)} ${r(y)}`
        + `H${r(back - 20)}Q${r(back)} ${r(y)} ${r(back)} ${r(y - 20)}`),
    steps: [
      ...MAIN.map(([key, along]): FlowStep => ({ key, x: BAND + 12, y: at(along), align: 'start' })),
      { key: 'stockRejected', x: BAND + 12, y: at(REJECTED_AT) - 52, align: 'start' },
      ...BACK.map(([key, along]): FlowStep => ({
        key, x: lane - 22, y: key === 'paymentFailed' ? at(FAILED_AT) - 56 : at(along), align: 'end'
      }))
    ],
    arrows: [0.135, 0.335].map(along => `M${r(lane - 27)} ${r(at(along))}l5 -5l5 5`)
  };
}
