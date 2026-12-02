import { useEffect, useMemo, useState } from 'react';
import {
  Background,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Handle,
  Position,
  ReactFlow,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { LineageNode, NodeStatus } from '@credence/shared';

export interface BlockNodeData extends Record<string, unknown> {
  blockIndex: number;
  node: LineageNode;
  isForked: boolean;
  isSelected: boolean;
  onSelect: (node: LineageNode) => void;
}

export interface ChainEdgeData extends Record<string, unknown> {
  sourceStatus: NodeStatus;
  targetStatus: NodeStatus;
  isForkEdge: boolean;
}

type BlockRfNode = Node<BlockNodeData, 'blockNode'>;
type ChainRfEdge = Edge<ChainEdgeData, 'chainEdge'>;

function CustodyBlockNode({ data }: NodeProps<BlockRfNode>) {
  const { node, blockIndex, isForked, isSelected, onSelect } = data;
  const statusClass = `status-${node.status.toLowerCase()}`;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(node)}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(node);
        }
      }}
      className={`custody-rf-node ${statusClass} ${isForked ? 'is-forked-block' : 'animate-assemble'
        } ${isSelected ? 'is-selected' : ''}`}
    >
      {blockIndex > 0 && (
        <Handle
          type="target"
          position={isForked || blockIndex === 4 ? Position.Left : Position.Top}
          className="custody-handle"
        />
      )}

      <div className="rf-node-top">
        <span className="rf-node-step">
          {isForked ? `CONTRADICTION FORK · BLK #${blockIndex}` : `BLOCK #${blockIndex}`}
        </span>
        <span className={`rf-status-badge ${node.status.toLowerCase()}`}>
          {node.status === 'FAIL' ? 'REJECTED' : node.status}
        </span>
      </div>

      <h3 className="rf-node-title">{node.label}</h3>

      {node.evidence?.keyId && (
        <div className="key-chip-row">
          <span>KEY: {node.evidence.keyId}</span>
          <span>{node.evidence.signedAt?.slice(11, 19) ?? 'Ed25519'}</span>
        </div>
      )}

      <code className="rf-node-hash">HASH: {node.hashPreview}</code>
      <p className="rf-node-detail">{node.detail}</p>

      {isForked && node.evidence && (
        <div className="fracture-box">
          {node.evidence.expected && (
            <div>
              <b>Signed Chain:</b> {node.evidence.expected}
            </div>
          )}
          {node.evidence.actual && (
            <div>
              <b>Submitted Form:</b> {node.evidence.actual}
            </div>
          )}
        </div>
      )}

      {!isForked && blockIndex < 6 && (
        <Handle
          type="source"
          position={blockIndex === 3 ? Position.Right : Position.Bottom}
          className="custody-handle"
        />
      )}
    </div>
  );
}

function CustodyChainEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps<ChainRfEdge>) {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const isFork = Boolean(data?.isForkEdge);
  const isPass = !isFork && data?.sourceStatus === 'PASS' && data?.targetStatus === 'PASS';

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: isFork ? '#e24b2c' : isPass ? '#0a7a2f' : '#c47b2b',
          strokeWidth: isFork ? 3 : 2.6,
          strokeDasharray: isFork ? '7 4' : isPass ? undefined : '6 4',
        }}
      />
      {isFork && (
        <EdgeLabelRenderer>
          <div
            style={{ left: `${labelX}px`, top: `${labelY}px` }}
            className="fracture-edge-badge nodrag nopan"
          >
            ⚡ Chain Separated · Contradiction
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes = { blockNode: CustodyBlockNode };
const edgeTypes = { chainEdge: CustodyChainEdge };

export interface CustodyChainProps {
  nodes: LineageNode[];
  runId: number; // Increments every time Re-run is clicked to replay chain assembly
  selectedNodeId: string | null;
  onSelectNode: (node: LineageNode) => void;
  autoFitOnChange?: boolean;
}

export function CustodyChain({
  nodes,
  runId,
  selectedNodeId,
  onSelectNode,
  autoFitOnChange = false,
}: CustodyChainProps) {
  // Only render up to the first FAIL block (we do not mint downstream blocks after a break)
  const activeSequence = useMemo(() => {
    const out: LineageNode[] = [];
    for (const n of nodes) {
      if (n.status === 'SKIPPED') break;
      out.push(n);
      if (n.status === 'FAIL') break;
    }
    return out;
  }, [nodes]);

  const [visibleCount, setVisibleCount] = useState(0);
  const [flowInstance, setFlowInstance] =
    useState<ReactFlowInstance<BlockRfNode, ChainRfEdge> | null>(null);

  // Step-by-step progressive block formation whenever runId or nodes change
  useEffect(() => {
    setVisibleCount(1);
    if (activeSequence.length <= 1) return;

    const timer = window.setInterval(() => {
      setVisibleCount(prev => {
        if (prev >= activeSequence.length) {
          window.clearInterval(timer);
          return prev;
        }
        return prev + 1;
      });
    }, 360);

    return () => window.clearInterval(timer);
  }, [runId, activeSequence]);

  const { rfNodes, rfEdges } = useMemo(() => {
    const slice = activeSequence.slice(0, visibleCount);
    const builtNodes: BlockRfNode[] = [];
    const builtEdges: ChainRfEdge[] = [];

    slice.forEach((n, idx) => {
      const isForked = n.status === 'FAIL';
      // Compact 2-column centered layout (Blocks #0-#3 left, #4-#6 right) so all 7 blocks
      // stay readable and centered without manual zoom; failing blocks fork right.
      const col = idx < 4 ? 0 : 1;
      const row = idx < 4 ? idx : idx - 4;
      const baseX = col === 0 ? 40 : 370;
      const baseY = 24 + row * 172;
      const x = isForked ? baseX + 330 : baseX;
      const y = isForked ? baseY + 18 : baseY;

      builtNodes.push({
        id: n.id,
        type: 'blockNode',
        position: { x, y },
        draggable: false,
        data: {
          blockIndex: idx,
          node: n,
          isForked,
          isSelected: selectedNodeId === n.id,
          onSelect: onSelectNode,
        },
      });

      if (idx > 0) {
        const prev = slice[idx - 1];
        builtEdges.push({
          id: `link-${prev.id}-${n.id}`,
          source: prev.id,
          target: n.id,
          type: 'chainEdge',
          animated: !isForked && n.status === 'PASS',
          data: {
            sourceStatus: prev.status,
            targetStatus: n.status,
            isForkEdge: isForked,
          },
        });
      }
    });

    return { rfNodes: builtNodes, rfEdges: builtEdges };
  }, [activeSequence, visibleCount, selectedNodeId, onSelectNode]);

  useEffect(() => {
    if (!autoFitOnChange || !flowInstance || rfNodes.length === 0) return;
    const t = window.setTimeout(() => {
      void flowInstance.fitView({ padding: 0.16, maxZoom: 0.95, duration: 280 });
    }, 60);
    return () => window.clearTimeout(t);
  }, [autoFitOnChange, flowInstance, rfNodes.length, runId]);

  const lastVisible = activeSequence[Math.min(visibleCount, activeSequence.length) - 1];
  const isAssembling = visibleCount < activeSequence.length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="chain-progress-bar">
        <strong>Chain Status:</strong>
        {isAssembling ? (
          <span>
            Verifying &amp; linking Block #{visibleCount} of {activeSequence.length}…
          </span>
        ) : lastVisible?.status === 'FAIL' ? (
          <span style={{ color: '#c93d22', fontWeight: 700 }}>
            CHAIN FORKED AT BLOCK #{activeSequence.length - 1} ({lastVisible.label}) —{' '}
            {lastVisible.detail}
          </span>
        ) : lastVisible?.status === 'PENDING' ? (
          <span style={{ color: '#945611', fontWeight: 600 }}>
            Cryptographic blocks #0–#5 linked. Awaiting physical paper/PDF scan to seal
            Block #6.
          </span>
        ) : (
          <span style={{ color: '#0a7a2f', fontWeight: 700 }}>
            ALL 7 BLOCKS VERIFIED &amp; SEALED INTO CHAIN
          </span>
        )}
      </div>

      <div className="flow-canvas-wrap" style={{ flex: 1 }}>
        <ReactFlow
          className="light"
          nodes={rfNodes}
          edges={rfEdges}
          onInit={instance => setFlowInstance(instance)}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView
          fitViewOptions={{ padding: 0.16 }}
          minZoom={0.35}
          maxZoom={1.5}
          nodesConnectable={false}
          elementsSelectable={false}
          proOptions={{ hideAttribution: true }}
        >
          <Background bgColor="#fcfaf6" color="#d4cdc0" gap={22} size={1.5} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </div>
  );
}