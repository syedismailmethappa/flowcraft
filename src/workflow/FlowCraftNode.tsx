import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { AlertCircle, CheckCircle2, Loader2, MinusCircle } from 'lucide-react';
import { NodeIcon } from '../components/NodeIcon';
import { getNodeDefinition } from '../nodes/registry';
import type { WorkflowNodeData } from '../types';

export type FlowCraftCanvasNode = Node<WorkflowNodeData, 'flowcraftNode'>;

export function FlowCraftNode({ data, selected }: NodeProps<FlowCraftCanvasNode>) {
  const def = getNodeDefinition(data.nodeType);
  const outputs = def.outputs.length > 0 ? def.outputs : [];
  const hasInput = def.inputs.length > 0;

  const statusIcon =
    data.executionStatus === 'completed' ? (
      <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E]" />
    ) : data.executionStatus === 'failed' ? (
      <AlertCircle className="w-3.5 h-3.5 text-[#EF4444]" />
    ) : data.executionStatus === 'running' ? (
      <Loader2 className="w-3.5 h-3.5 text-[#3B82F6] animate-spin" />
    ) : data.executionStatus === 'skipped' ? (
      <MinusCircle className="w-3.5 h-3.5 text-[var(--fc-text-subtle)]" />
    ) : null;

  return (
    <div
      className={`min-w-[216px] max-w-[260px] rounded-xl border transition-all duration-150 bg-[var(--fc-card)] shadow-lg ${
        selected
          ? 'ring-2 ring-[#8B5CF6]/45 border-[#8B5CF6]'
          : 'border-[var(--fc-border-strong)] hover:border-[#8B5CF6]/55'
      }`}
    >
      {hasInput && (
        <Handle
          type="target"
          position={Position.Left}
          className="!w-3 !h-3 !bg-[var(--fc-elevated)] !border-2 !border-[#94A3B8] hover:!border-[#8B5CF6]"
        />
      )}

      <div className="p-3.5 flex items-start gap-3">
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
          style={{ backgroundColor: `${def.color}20`, color: def.color }}
        >
          <NodeIcon name={def.icon} className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[var(--fc-text)] truncate">
              {data.label || def.name}
            </p>
            {statusIcon}
          </div>
          <p className="text-[11px] text-[var(--fc-text-muted)] truncate mt-0.5">
            {def.name}
          </p>
          {data.executionDurationMs !== undefined && (
            <p className="text-[10px] font-mono-tabular text-[var(--fc-text-subtle)] mt-1">
              {data.executionDurationMs} ms · {data.executionStatus}
            </p>
          )}
        </div>
      </div>

      {outputs.length === 1 && (
        <Handle
          type="source"
          id={outputs[0] === 'default' ? undefined : outputs[0]}
          position={Position.Right}
          className="!w-3 !h-3 !bg-[var(--fc-elevated)] !border-2 hover:!border-[#8B5CF6]"
          style={{ borderColor: def.color }}
        />
      )}

      {outputs.length > 1 && (
        <div className="border-t border-[var(--fc-border)] px-3 py-2 flex flex-col gap-1.5 bg-[var(--fc-sidebar)]/60 rounded-b-xl">
          {outputs.map((handleId, idx) => (
            <div key={handleId} className="relative flex items-center justify-end pr-2 text-[10px] font-mono-tabular text-[var(--fc-text-muted)]">
              <span className="capitalize">{handleId.replace(/_/g, ' ')}</span>
              <Handle
                type="source"
                id={handleId}
                position={Position.Right}
                style={{
                  right: -18,
                  top: '50%',
                  borderColor: idx === 0 ? '#22C55E' : def.color,
                }}
                className="!w-2.5 !h-2.5 !bg-[var(--fc-elevated)] !border-2"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
