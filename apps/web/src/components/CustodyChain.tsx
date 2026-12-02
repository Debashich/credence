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
      className={`custody-rf-node ${statusClass} ${
        isForked ? 'is-forked-block' : 'animate-assemble'
      } ${isSelected ? 'is-selected' : ''}`}
    >
      {blockIndex > 0 && (
        <Handle
          type="target"
          position={isForked ? Position.Left : Position.Top}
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
        <Handle type="source" position={Position.Bottom} className="custody-handle" />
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
          stroke: isFork ? '#f43f5e' : isPass ? '#10b981' : '#f59e0b',
          strokeWidth: isFork ? 2.8 : 2.3,
          strokeDasharray: isFork ? '7 5' : isPass ? undefined : '5 5',
          filter: isFork
            ? 'drop-shadow(0 0 8px rgba(244, 63, 94, 0.8))'
            : 'drop-shadow(0 0 6px rgba(16, 185, 129, 0.5))',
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
      // Valid blocks stack vertically down the main chain (x: 120);
      // A failing block separates and forks off to the right (x: 500)!
      const x = isForked ? 500 : 120;
      const y = isForked ? 32 + idx * 178 + 24 : 32 + idx * 178;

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
    void flowInstance.fitView({ padding: 0.18, maxZoom: 0.85, duration: 350 });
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
          <span style={{ color: '#fb7185', fontWeight: 700 }}>
            CHAIN FORKED AT BLOCK #{activeSequence.length - 1} ({lastVisible.label}) —{' '}
            {lastVisible.detail}
          </span>
        ) : lastVisible?.status === 'PENDING' ? (
          <span style={{ color: '#fcd34d', fontWeight: 600 }}>
            Cryptographic blocks #0–#5 linked. Awaiting physical paper/PDF scan to seal
            Block #6.
          </span>
        ) : (
          <span style={{ color: '#34d399', fontWeight: 700 }}>
            ALL 7 BLOCKS VERIFIED &amp; SEALED INTO CHAIN
          </span>
        )}
      </div>

      <div className="flow-canvas-wrap" style={{ flex: 1 }}>
        <ReactFlow
          nodes={rfNodes}
          edges={rfEdges}
          onInit={instance => setFlowInstance(instance)}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView
          fitViewOptions={{ padding: 0.18 }}
          minZoom={0.45}
          maxZoom={1.5}
          nodesConnectable={false}
          elementsSelectable={false}
          proOptions={{ hideAttribution: true }}
        >
          <Background color="#1e293b" gap={22} size={1.2} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </div>
  );
}