import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { AlertCircle, CheckCircle2, Loader2, MinusCircle } from 'lucide-react';
import { NodeIcon } from '../components/NodeIcon';
import { CATEGORY_META, getNodeDefinition } from '../nodes/registry';
import type { WorkflowNodeData } from '../types';

export type FlowCraftCanvasNode = Node<WorkflowNodeData, 'flowcraftNode'>;

export function FlowCraftNode({ data, selected }: NodeProps<FlowCraftCanvasNode>) {
  const def = getNodeDefinition(data.nodeType);
  const outputs = def.outputs.length > 0 ? def.outputs : [];
  const hasInput = def.inputs.length > 0;
  const categoryLabel = CATEGORY_META[def.category]?.label ?? def.category;

  const categoryPalette: Record<string, { accent: string; kicker: string }> = {
    trigger: { accent: '#F5A623', kicker: 'TRIGGER' },
    ai: { accent: '#EA4B71', kicker: 'GEMINI AI' },
    logic: { accent: '#FFB3C7', kicker: 'CONDITIONAL' },
    data: { accent: '#FFB3C7', kicker: 'STEP' },
    communication: { accent: '#10B981', kicker: 'ACTION' },
    http: { accent: '#10B981', kicker: 'ACTION' },
    utility: { accent: '#10B981', kicker: 'ACTION' },
  };
  const palette = categoryPalette[def.category] ?? { accent: def.color, kicker: categoryLabel.toUpperCase() };

  // Match luminous rim glow to execution state when active, otherwise screenshot category accent
  const accentColor =
    data.executionStatus === 'completed'
      ? '#10B981'
      : data.executionStatus === 'failed'
        ? '#EF4444'
        : data.executionStatus === 'running'
          ? '#F5A623'
          : palette.accent;

  const statusIcon =
    data.executionStatus === 'completed' ? (
      <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399] shrink-0" />
    ) : data.executionStatus === 'failed' ? (
      <AlertCircle className="w-3.5 h-3.5 text-[#F87171] shrink-0" />
    ) : data.executionStatus === 'running' ? (
      <Loader2 className="w-3.5 h-3.5 text-[#F5A623] animate-spin shrink-0" />
    ) : data.executionStatus === 'skipped' ? (
      <MinusCircle className="w-3.5 h-3.5 text-[var(--fc-text-subtle)] shrink-0" />
    ) : null;

  return (
    <div
      className="group relative min-w-[228px] max-w-[268px] rounded-[13px] border transition-all duration-150 bg-[var(--fc-card)] dark:bg-[#0D1017]/95 backdrop-blur-md hover:-translate-y-0.5"
      style={{
        borderColor: selected ? accentColor : `${accentColor}88`,
        boxShadow: selected
          ? `0 0 32px -4px ${accentColor}75, 0 0 0 1.5px ${accentColor}CC, inset 0 0 22px -10px ${accentColor}50`
          : `0 12px 30px -12px rgba(0, 0, 0, 0.45), 0 0 22px -8px ${accentColor}48, inset 0 1px 0 rgba(255,255,255,0.08)`,
      }}
    >
      {/* Subtle top-left luminous corner wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[12px] opacity-0 dark:opacity-100"
        style={{
          background: `linear-gradient(155deg, ${accentColor}1E 0%, transparent 55%)`,
        }}
      />

      {hasInput && (
        <Handle
          type="target"
          position={Position.Left}
          className="!w-3 !h-3 !bg-[#0E1118] !border-2 hover:!scale-110 transition-transform"
          style={{ borderColor: accentColor, boxShadow: `0 0 8px ${accentColor}88` }}
        />
      )}

      <div className="relative p-3.5 flex items-start gap-3">
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
          style={{
            backgroundColor: `${accentColor}26`,
            color: accentColor,
            boxShadow: `inset 0 0 0 1px ${accentColor}55, 0 0 14px -4px ${accentColor}66`,
          }}
        >
          <NodeIcon name={def.icon} className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[9.5px] font-bold tracking-wider uppercase truncate"
              style={{ color: accentColor }}
            >
              {palette.kicker}
            </span>
            {statusIcon}
          </div>
          <p className="text-[13px] font-semibold text-[var(--fc-text)] truncate mt-0.5 leading-snug">
            {data.label || def.name}
          </p>
          <p className="text-[11px] text-[var(--fc-text-muted)] truncate mt-0.5">
            {def.name}
          </p>
          {data.executionStatus && (
            <p
              className="text-[10px] font-mono-tabular font-medium mt-1.5 flex items-center gap-1.5"
              style={{
                color:
                  data.executionStatus === 'completed'
                    ? '#34D399'
                    : data.executionStatus === 'failed'
                      ? '#F87171'
                      : data.executionStatus === 'running'
                        ? '#F5A623'
                        : 'var(--fc-text-subtle)',
              }}
            >
              <span>
                Status: {data.executionStatus === 'completed' ? 'Successful' : data.executionStatus}
              </span>
              {data.executionDurationMs !== undefined && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{data.executionDurationMs} ms</span>
                </>
              )}
            </p>
          )}
        </div>
      </div>

      {outputs.length === 1 && (
        <Handle
          type="source"
          id={outputs[0] === 'default' ? undefined : outputs[0]}
          position={Position.Right}
          className="!w-3 !h-3 !bg-[#0E1118] !border-2 hover:!scale-110 transition-transform"
          style={{ borderColor: accentColor, boxShadow: `0 0 8px ${accentColor}88` }}
        />
      )}

      {outputs.length > 1 && (
        <div className="relative border-t border-[var(--fc-border)] px-3 py-2 flex flex-col gap-1.5 bg-[var(--fc-sidebar)]/70 dark:bg-black/25 rounded-b-[12px]">
          {outputs.map((handleId, idx) => {
            const handleColor = idx === 0 ? '#10B981' : accentColor;
            return (
              <div
                key={handleId}
                className="relative flex items-center justify-end pr-2 text-[10px] font-mono-tabular text-[var(--fc-text-muted)]"
              >
                <span className="capitalize">{handleId.replace(/_/g, ' ')}</span>
                <Handle
                  type="source"
                  id={handleId}
                  position={Position.Right}
                  style={{
                    right: -18,
                    top: '50%',
                    borderColor: handleColor,
                    boxShadow: `0 0 8px ${handleColor}88`,
                  }}
                  className="!w-2.5 !h-2.5 !bg-[#0E1118] !border-2"
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
