export type Block = [number, number, number, number, string, number];

export function mid(block: Block): [number, number] {
  return [block[0] + block[2] / 2, block[1] + block[3] / 2];
}

export function pathOf(blocks: Block[]): string {
  return blocks
    .map(mid)
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`)
    .join(' ');
}

export function Blocks({ items }: { items: Block[] }) {
  return (
    <g>
      {items.map(([x, y, w, h, fill, opacity], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} fill={fill} opacity={opacity} />
      ))}
    </g>
  );
}

export function CornerMesh({
  className,
  groups,
  chains,
  viewBox = '0 0 1440 820',
}: {
  className: string;
  groups: Block[][];
  chains: Block[][];
  viewBox?: string;
}) {
  const joints = chains.flat().map(mid);
  return (
    <svg className={className} viewBox={viewBox} preserveAspectRatio="none" aria-hidden="true">
      {groups.map((items, idx) => (
        <Blocks key={idx} items={items} />
      ))}
      <g fill="none" stroke="#1a1a1a" strokeWidth="1.2">
        {chains.map((branch, idx) => (
          <path key={idx} d={pathOf(branch)} />
        ))}
      </g>
      {joints.map(([x, y], idx) => (
        <rect
          key={`${idx}-${x}-${y}`}
          x={x - 4.5}
          y={y - 4.5}
          width="9"
          height="9"
          fill="#fff"
          stroke="#1a1a1a"
          strokeWidth="1.4"
        />
      ))}
    </svg>
  );
}
