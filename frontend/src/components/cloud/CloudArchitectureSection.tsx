import { useState } from 'react';
import { ArrowRight, Cloud, Database, Globe, HardDrive, Lock, Server } from 'lucide-react';
import { StatusBadge } from '../StatusBadge';
import { CloudStatusData } from '../../types';

interface TopologyNode {
  id: 'browser' | 'vercel' | 'render' | 'auth' | 'postgres' | 'storage';
  name: string;
  provider: string;
  icon: typeof Cloud;
  responsibility: string;
  protocol: string;
}

const TOPOLOGY_NODES: TopologyNode[] = [
  {
    id: 'browser',
    name: 'Client Browser',
    provider: 'HTTPS Thin Client',
    icon: Globe,
    responsibility: 'Renders the React SPA and sends authenticated REST requests over HTTPS.',
    protocol: 'HTTPS / JSON + Bearer JWT',
  },
  {
    id: 'vercel',
    name: 'Frontend Hosting',
    provider: 'Vercel Edge CDN',
    icon: Cloud,
    responsibility: 'Serves static compiled frontend bundles globally with zero backend secrets.',
    protocol: 'Static HTTPS CDN + SPA Rewrites',
  },
  {
    id: 'render',
    name: 'Stateless API',
    provider: 'Render Web Service',
    icon: Server,
    responsibility: 'Runs Express REST endpoints, RBAC guards, depreciation logic, upload streaming, and backup jobs.',
    protocol: 'Stateless Node.js / REST',
  },
  {
    id: 'auth',
    name: 'Identity & Auth',
    provider: 'Supabase Auth',
    icon: Lock,
    responsibility: 'Manages user credentials and issues JWTs verified per request by backend middleware.',
    protocol: 'JWT / Supabase Admin API',
  },
  {
    id: 'postgres',
    name: 'Relational Database',
    provider: 'Supabase PostgreSQL',
    icon: Database,
    responsibility: 'Persists assets, lifecycle history, maintenance, departments, users, audit logs, and backup metadata.',
    protocol: 'SSL PostgreSQL Pool (pg)',
  },
  {
    id: 'storage',
    name: 'Object Storage',
    provider: 'Supabase Storage',
    icon: HardDrive,
    responsibility: 'Stores private asset documents and compressed database backup archives off server disk.',
    protocol: 'Private Buckets + 120s Signed URLs',
  },
];

export function CloudArchitectureSection({ status }: { status: CloudStatusData }) {
  const [selectedId, setSelectedId] = useState<TopologyNode['id']>('render');
  const selected = TOPOLOGY_NODES.find((n) => n.id === selectedId) || TOPOLOGY_NODES[2];

  const getNodeStatus = (id: TopologyNode['id']): string => {
    if (id === 'browser' || id === 'vercel') return 'connected';
    if (id === 'render') return status.backend.status;
    if (id === 'auth') return status.authentication.status;
    if (id === 'postgres') return status.database.status;
    return status.storage.status;
  };

  const getRuntimeDetail = (id: TopologyNode['id']): string => {
    if (id === 'browser') {
      return `Origin: ${typeof window !== 'undefined' ? window.location.origin : 'Browser'}`;
    }
    if (id === 'vercel') {
      return `Configured Public URL: ${status.frontend.configuredPublicUrl || 'Local / Development'}`;
    }
    if (id === 'render') {
      return `${status.backend.provider} • Node ${status.backend.nodeVersion} • ${status.backend.environment} • Stateless: ${status.backend.stateless ? 'Yes' : 'No'}`;
    }
    if (id === 'auth') {
      return status.authentication.error || `Latency: ${status.authentication.latencyMs ?? '—'} ms`;
    }
    if (id === 'postgres') {
      return status.database.error || `PostgreSQL ${status.database.serverVersion || '—'} • Latency: ${status.database.latencyMs ?? '—'} ms`;
    }
    return status.storage.error || `Buckets: ${status.storage.availableBuckets.join(', ') || 'None'} • Latency: ${status.storage.latencyMs ?? '—'} ms`;
  };

  return (
    <div className="enterprise-card p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5D7C3] pb-3.5">
        <div>
          <h2 className="text-sm font-semibold text-[#533416]">Service Topology & Request Flow</h2>
          <p className="text-xs text-[#7A5E40] mt-0.5">
            Decoupled cloud components and live runtime configuration. Select a node to inspect connection details.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        <div className="lg:col-span-2 flex items-center">
          <NodeCard
            node={TOPOLOGY_NODES[0]}
            active={selectedId === 'browser'}
            liveStatus={getNodeStatus('browser')}
            onClick={() => setSelectedId('browser')}
          />
        </div>
        <div className="hidden lg:flex items-center justify-center text-[#9B856E]">
          <ArrowRight className="h-4 w-4" />
        </div>
        <div className="lg:col-span-2 flex items-center">
          <NodeCard
            node={TOPOLOGY_NODES[1]}
            active={selectedId === 'vercel'}
            liveStatus={getNodeStatus('vercel')}
            onClick={() => setSelectedId('vercel')}
          />
        </div>
        <div className="hidden lg:flex items-center justify-center text-[#9B856E]">
          <ArrowRight className="h-4 w-4" />
        </div>
        <div className="lg:col-span-2 flex items-center">
          <NodeCard
            node={TOPOLOGY_NODES[2]}
            active={selectedId === 'render'}
            liveStatus={getNodeStatus('render')}
            onClick={() => setSelectedId('render')}
          />
        </div>
        <div className="hidden lg:flex items-center justify-center text-[#9B856E]">
          <ArrowRight className="h-4 w-4" />
        </div>
        <div className="lg:col-span-3 space-y-2">
          {TOPOLOGY_NODES.slice(3).map((node) => (
            <NodeCard
              key={node.id}
              node={node}
              active={selectedId === node.id}
              liveStatus={getNodeStatus(node.id)}
              onClick={() => setSelectedId(node.id)}
              compact
            />
          ))}
        </div>
      </div>

      <div className="rounded-md border border-[#E5D7C3] bg-[#FBF5EC] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5D7C3] pb-2">
          <div className="flex items-center gap-2">
            <selected.icon className="h-4 w-4 text-[#CE7F20]" />
            <span className="text-xs font-semibold text-[#533416]">{selected.name}</span>
            <span className="text-xs text-[#7A5E40]">({selected.provider})</span>
          </div>
          <StatusBadge value={getNodeStatus(selected.id)} />
        </div>
        <dl className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#7A5E40]">Responsibility</dt>
            <dd className="mt-0.5 text-[#2A1B0C]">{selected.responsibility}</dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#7A5E40]">Interface / Protocol</dt>
            <dd className="mt-0.5 font-mono text-[11px] text-[#533416]">{selected.protocol}</dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#7A5E40]">Live Runtime Status</dt>
            <dd className="mt-0.5 font-mono text-[11px] text-[#2A1B0C] break-words">
              {getRuntimeDetail(selected.id)}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function NodeCard({
  node,
  active,
  liveStatus,
  onClick,
  compact = false,
}: {
  node: TopologyNode;
  active: boolean;
  liveStatus: string;
  onClick: () => void;
  compact?: boolean;
}) {
  const Icon = node.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left rounded-md border transition-colors ${
        compact ? 'px-3 py-2.5' : 'p-3.5 h-full flex flex-col justify-between'
      } ${
        active
          ? 'border-[#CE7F20] bg-[#EEDFC7]/45'
          : 'border-[#E5D7C3] bg-white hover:border-[#D3BC9A] hover:bg-[#FAF6F0]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[#CE7F20]' : 'text-[#7A5E40]'}`} />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#533416] truncate">{node.name}</p>
            <p className="text-[11px] text-[#7A5E40] truncate">{node.provider}</p>
          </div>
        </div>
        <StatusBadge value={liveStatus} />
      </div>
    </button>
  );
}
