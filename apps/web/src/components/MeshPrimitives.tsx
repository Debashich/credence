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
