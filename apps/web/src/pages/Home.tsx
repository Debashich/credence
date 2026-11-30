import { useState } from 'react';
import { Link } from 'react-router-dom';
import { session } from '../api';
import { Arrow, Shell } from '../components/Shell';
import '../home.css';

type Block = [number, number, number, number, string, number];

const LEFT: Block[] = [
  [0, 18, 72, 84, '#4d82f2', 1],
  [72, 0, 96, 112, '#2456d6', 1],
  [168, 28, 78, 72, '#5c90f6', 0.95],
  [0, 102, 88, 72, '#2f62d8', 1],
  [88, 112, 104, 52, '#3d74f0', 0.95],
  [192, 104, 56, 64, '#8eb6ff', 0.82],
  [16, 174, 76, 48, '#2456d6', 0.92],
  [92, 166, 92, 58, '#6aa0f8', 0.88],
  [184, 168, 46, 46, '#c4b0ea', 0.72],
  [0, 222, 58, 44, '#9ec0ff', 0.55],
  [58, 230, 50, 38, '#d5e4ff', 0.42],
  [150, 222, 42, 36, '#e07a62', 0.62],
  [198, 206, 32, 32, '#f3c2b6', 0.4],
  [64, 310, 44, 40, '#d7e4ff', 0.5],
  [112, 338, 34, 34, '#e0d4f4', 0.42],
  [28, 368, 30, 30, '#e07a62', 0.38],
];

const RIGHT: Block[] = [
  [1276, 0, 88, 92, '#2456d6', 1],
  [1364, 0, 76, 120, '#1f4ec4', 1],
  [1188, 24, 92, 76, '#3d74f0', 1],
  [1288, 92, 88, 60, '#4d82f2', 0.95],
  [1164, 100, 64, 56, '#7eabff', 0.78],
  [1228, 152, 108, 48, '#5c90f6', 0.9],
  [1348, 152, 68, 70, '#3d74f0', 0.86],
  [1108, 156, 52, 42, '#c5d6ff', 0.48],
  [1188, 204, 76, 42, '#b9a6e4', 0.58],
  [1310, 214, 52, 40, '#e07a62', 0.55],
  [1388, 222, 44, 34, '#f3c2b6', 0.38],
  [1124, 250, 40, 34, '#d5e4ff', 0.36],
  [1410, 268, 30, 28, '#e07a62', 0.32],
];

const BOTTOM: Block[] = [
  [150, 690, 34, 30, '#9ec0ff', 0.38],
  [210, 730, 32, 28, '#e07a62', 0.42],
  [280, 688, 46, 36, '#d5e4ff', 0.4],
  [350, 668, 54, 44, '#f3c2b6', 0.7],
  [412, 712, 76, 62, '#e07a62', 0.96],
  [490, 668, 62, 88, '#d4533c', 1],
  [556, 748, 70, 48, '#e88a74', 0.92],
  [630, 692, 52, 66, '#c45a8a', 0.86],
  [688, 760, 58, 40, '#d4a0c4', 0.72],
  [754, 708, 48, 52, '#b9a6e0', 0.66],
  [812, 768, 40, 30, '#9eb6f0', 0.5],
  [868, 692, 54, 38, '#7eabff', 0.48],
  [960, 736, 40, 36, '#e07a62', 0.36],
  [1036, 688, 52, 34, '#8eb6ff', 0.42],
  [1120, 744, 48, 32, '#c5d6ff', 0.4],
  [1196, 678, 60, 42, '#b7d0ff', 0.46],
  [1276, 732, 46, 36, '#9ec0ff', 0.34],
  [1348, 676, 44, 32, '#d5e4ff', 0.3],
  [470, 812, 34, 26, '#f3c2b6', 0.45],
  [80, 640, 36, 32, '#d7e4ff', 0.32],
  [20, 700, 28, 28, '#e07a62', 0.28],
];

const BRIDGES: Block[] = [
  [28, 468, 40, 34, '#d7e4ff', 0.5],
  [108, 572, 44, 36, '#e07a62', 0.5],
  [1364, 492, 44, 38, '#8eb6ff', 0.58],
  [1328, 352, 48, 38, '#5c90f6', 0.62],
  [1284, 258, 42, 36, '#c4b0ea', 0.58],
];

function mid(block: Block): [number, number] {
  return [block[0] + block[2] / 2, block[1] + block[3] / 2];
}

const RISE: Block[] = [
  [520, 648, 36, 30, '#d5e4ff', 0.55],
  [648, 598, 34, 28, '#c4b0ea', 0.62],
  [784, 648, 36, 30, '#f3c2b6', 0.5],
];

const DENDRITES: Block[][] = [
  [LEFT[7], LEFT[5], LEFT[2]],
  [BOTTOM[5], RISE[0], RISE[1], RISE[2], BOTTOM[11]],
];
const CHAIN: Block[] = [
  LEFT[6],
  LEFT[7],
  LEFT[13],
  BRIDGES[0],
  BRIDGES[1],
  BOTTOM[3],
  BOTTOM[4],
  BOTTOM[5],
  BOTTOM[7],
  BOTTOM[8],
  BOTTOM[11],
  BOTTOM[13],
  BOTTOM[15],
  BOTTOM[17],
  BRIDGES[2],
  BRIDGES[3],
  BRIDGES[4],
  RIGHT[6],
  RIGHT[3],
  RIGHT[0],
];

export function Home() {
  const signedIn = Boolean(session.token());
  const desk = signedIn ? '/dashboard' : '/login';
  const deskLabel = signedIn ? 'Open desk' : 'Sign in';
  const [notice, setNotice] = useState(true);

  return (
    <Shell full>
      {notice && (
        <div className="banner">
          <p>
            Four roles sign every certificate. A verifier can check one without an account.{' '}
            <Link to="/verify">Verify one</Link>
          </p>
          <button type="button" aria-label="Dismiss notice" onClick={() => setNotice(false)}>
            ×
          </button>
        </div>
      )}

      <section className="hero">
        <Mesh />
        <div className="hero-copy">
          <h1>
            Trust Is A Choice.
            <br />
            The Signed Record
            <br />
            Already Proves It.
          </h1>
          <p>Ed25519 signatures, a Merkle root, and a hash-linked audit trail.</p>
          <div className="hero-actions">
            <Link className="btn solid" to="/verify">
              Verify a certificate <Arrow />
            </Link>
            <Link className="btn ghost" to={desk}>
              {deskLabel}
            </Link>
          </div>
        </div>
      </section>
    </Shell>
  );
}

function Blocks({ items }: { items: Block[] }) {
  return (
    <g>
      {items.map(([x, y, w, h, fill, opacity], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} fill={fill} opacity={opacity} />
      ))}
    </g>
  );
}

function pathOf(blocks: Block[]) {
  return blocks.map(mid).map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join(' ');
}

function Mesh() {
  const joints = CHAIN.map(mid);
  const tips = DENDRITES.flatMap((branch) => branch.slice(1).map(mid));
  return (
    <svg className="mesh" viewBox="0 0 1440 860" preserveAspectRatio="none" aria-hidden="true">
      <Blocks items={LEFT} />
      <Blocks items={RIGHT} />
      <Blocks items={BOTTOM} />
      <Blocks items={BRIDGES} />
      <Blocks items={RISE} />
      <g fill="none" stroke="#1a1a1a" strokeWidth="1.35">
        <path d={pathOf(CHAIN)} />
        {DENDRITES.map((branch) => (
          <path key={pathOf(branch)} d={pathOf(branch)} />
        ))}
      </g>
      {[...joints, ...tips].map(([x, y]) => (
        <rect
          key={`${x}-${y}`}
          x={x - 5}
          y={y - 5}
          width="10"
          height="10"
          fill="#fff"
          stroke="#1a1a1a"
          strokeWidth="1.6"
        />
      ))}
    </svg>
  );
}
