import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { auth } from '../lib/firebase';
import type { DeveloperStatsSnapshot, DifficultyLevel } from '../game/types';

interface DeveloperConsoleModalProps {
  onClose: () => void;
}

export function DeveloperConsoleModal({ onClose }: DeveloperConsoleModalProps) {
  const [stats, setStats] = useState<DeveloperStatsSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadStats = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        setError('Sign in with the authorized owner Google account to access developer diagnostics.');
        setLoading(false);
        return;
      }
      const resp = await fetch('/api/admin/stats', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        const body = (await resp.json().catch(() => ({}))) as { error?: string };
        setError(body.error || 'Access denied.');
        setLoading(false);
        return;
      }
      const data = (await resp.json()) as DeveloperStatsSnapshot;
      setStats(data);
    } catch {
      setError('Unable to reach server diagnostics endpoint.');
    } finally {
      setLoading(false);
    }
  };

  const updateConfig = async (patch: { maintenanceMode?: boolean; defaultDifficulty?: DifficultyLevel }) => {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      await fetch('/api/admin/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(patch),
      });
      await loadStats();
    } catch {
      setError('Failed to update server configuration.');
    }
  };

  useEffect(() => {
    void loadStats();
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-[#0e1015] border border-white/10 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <p className="text-xs text-stone-400">Protected Owner Console</p>
            <h2 className="font-display text-2xl text-stone-100">Server Diagnostics</h2>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => void loadStats()} className="p-2 text-stone-400 hover:text-white" aria-label="Refresh">
              <RefreshCw className="w-4 h-4" />
            </button>
            <button onClick={onClose} className="p-2 text-stone-400 hover:text-white" aria-label="Close">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {loading && <p className="text-sm text-stone-400">Checking authorization and server health…</p>}
          {error && <p className="text-sm text-red-400">{error}</p>}
          {stats && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bg-[#090b0f] border border-white/10 p-4">
                  <div className="text-xs text-stone-400">Status</div>
                  <div className="text-lg font-medium text-stone-100 mt-1 capitalize">{stats.status}</div>
                </div>
                <div className="bg-[#090b0f] border border-white/10 p-4">
                  <div className="text-xs text-stone-400">Active Rooms</div>
                  <div className="text-lg font-mono-tabular text-stone-100 mt-1">{stats.activeRoomsCount}</div>
                </div>
                <div className="bg-[#090b0f] border border-white/10 p-4">
                  <div className="text-xs text-stone-400">Connected Players</div>
                  <div className="text-lg font-mono-tabular text-stone-100 mt-1">{stats.connectedPlayersCount}</div>
                </div>
                <div className="bg-[#090b0f] border border-white/10 p-4">
                  <div className="text-xs text-stone-400">Memory / Uptime</div>
                  <div className="text-lg font-mono-tabular text-stone-100 mt-1">
                    {stats.memoryMb} MB · {Math.floor(stats.uptimeSec / 60)}m
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 border-t border-white/10 pt-4">
                <button
                  onClick={() => void updateConfig({ maintenanceMode: !stats.maintenanceMode })}
                  className={`px-4 py-2 text-xs font-medium border ${
                    stats.maintenanceMode
                      ? 'bg-red-800 border-red-500 text-white'
                      : 'bg-[#090b0f] border-white/15 text-stone-200 hover:border-white/30'
                  }`}
                >
                  Maintenance Mode: {stats.maintenanceMode ? 'ON' : 'OFF'}
                </button>
                <div className="flex items-center gap-2 text-xs text-stone-300">
                  <span>Default Difficulty:</span>
                  {(['normal', 'hard', 'nightmare'] as DifficultyLevel[]).map((d) => (
                    <button
                      key={d}
                      onClick={() => void updateConfig({ defaultDifficulty: d })}
                      className={`px-3 py-1.5 border capitalize ${
                        stats.defaultDifficulty === d
                          ? 'bg-red-950/50 border-red-500 text-white'
                          : 'border-white/10 text-stone-400 hover:border-white/25'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-stone-400 ml-auto">
                  TURN Relay: {stats.hasTurnServer ? 'Configured' : 'Not configured (STUN only)'}
                </span>
              </div>

              <div>
                <h3 className="text-sm font-medium text-stone-200 mb-2">Active Rooms</h3>
                {stats.rooms.length === 0 ? (
                  <p className="text-xs text-stone-500">No active multiplayer rooms.</p>
                ) : (
                  <div className="overflow-x-auto border border-white/10">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#090b0f] text-stone-400 border-b border-white/10">
                        <tr>
                          <th className="px-3 py-2">Code</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2">Players</th>
                          <th className="px-3 py-2">Difficulty</th>
                          <th className="px-3 py-2">Elapsed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 text-stone-200">
                        {stats.rooms.map((r) => (
                          <tr key={r.roomCode}>
                            <td className="px-3 py-2 font-mono-tabular">{r.roomCode}</td>
                            <td className="px-3 py-2">{r.status}</td>
                            <td className="px-3 py-2 font-mono-tabular">{r.playerCount}</td>
                            <td className="px-3 py-2 capitalize">{r.difficulty}</td>
                            <td className="px-3 py-2 font-mono-tabular">{r.elapsedSec}s</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-sm font-medium text-stone-200 mb-2">Recent Server Events</h3>
                <div className="bg-[#090b0f] border border-white/10 p-3 max-h-48 overflow-y-auto space-y-1 font-mono-tabular text-xs">
                  {stats.recentLogs.map((l, idx) => (
                    <div key={idx} className={l.level === 'error' ? 'text-red-400' : 'text-stone-400'}>
                      [{l.time.slice(11, 19)}] {l.message}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
