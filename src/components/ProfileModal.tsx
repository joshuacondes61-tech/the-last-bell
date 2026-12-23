import { useEffect, useState } from 'react';
import { LogOut, Trophy, X } from 'lucide-react';
import {
  fetchLeaderboard,
  fetchMatchHistory,
  type LeaderboardRow,
  type MatchHistoryItem,
  type StoredPlayerProfile,
} from '../lib/firebase';

interface ProfileModalProps {
  signedInEmail: string | null;
  profile: StoredPlayerProfile;
  onGoogleSignIn: () => void;
  onSignOut: () => void;
  onTogglePublic: (isPublic: boolean) => void;
  onClose: () => void;
}

export function ProfileModal({
  signedInEmail,
  profile,
  onGoogleSignIn,
  onSignOut,
  onTogglePublic,
  onClose,
}: ProfileModalProps) {
  const [tab, setTab] = useState<'stats' | 'history' | 'leaderboard'>('stats');
  const [history, setHistory] = useState<MatchHistoryItem[]>([]);
  const [board, setBoard] = useState<LeaderboardRow[]>([]);

  useEffect(() => {
    if (!signedInEmail) return;
    if (tab === 'history') {
      void fetchMatchHistory(profile.uid).then(setHistory);
    } else if (tab === 'leaderboard') {
      void fetchLeaderboard().then(setBoard);
    }
  }, [tab, signedInEmail, profile.uid]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-[#111318] border border-white/10 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <p className="text-xs text-stone-400">
              {signedInEmail ? `Signed in · ${profile.section}` : 'Guest Session (Local Only)'}
            </p>
            <h2 className="font-display text-2xl text-stone-100">{profile.displayName}</h2>
          </div>
          <button onClick={onClose} aria-label="Close profile" className="p-2 text-stone-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-3 border-b border-white/10 flex items-center justify-between gap-4 bg-[#0d0f14]">
          <div className="flex items-center gap-1">
            {(['stats', 'history', 'leaderboard'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                  tab === t ? 'bg-white/10 text-white' : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          {signedInEmail ? (
            <button onClick={onSignOut} className="flex items-center gap-1.5 text-xs text-stone-400 hover:text-white">
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          ) : (
            <button
              onClick={onGoogleSignIn}
              className="px-3.5 py-1.5 bg-red-700 hover:bg-red-600 text-xs font-medium text-white"
            >
              Sign in with Google
            </button>
          )}
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {tab === 'stats' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bg-[#090b0f] border border-white/10 p-4">
                  <div className="text-xs text-stone-400">Experience</div>
                  <div className="text-xl font-mono-tabular text-stone-100 mt-1">{profile.xp} XP</div>
                </div>
                <div className="bg-[#090b0f] border border-white/10 p-4">
                  <div className="text-xs text-stone-400">Escapes</div>
                  <div className="text-xl font-mono-tabular text-stone-100 mt-1">{profile.escapes}</div>
                </div>
                <div className="bg-[#090b0f] border border-white/10 p-4">
                  <div className="text-xs text-stone-400">Matches</div>
                  <div className="text-xl font-mono-tabular text-stone-100 mt-1">{profile.matchesPlayed}</div>
                </div>
                <div className="bg-[#090b0f] border border-white/10 p-4">
                  <div className="text-xs text-stone-400">Best Escape</div>
                  <div className="text-xl font-mono-tabular text-stone-100 mt-1">
                    {profile.fastestEscapeSec > 0 ? `${profile.fastestEscapeSec}s` : '—'}
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-xs text-stone-400 mb-2">Achievements</h3>
                {profile.achievements.length === 0 ? (
                  <p className="text-sm text-stone-500">Complete an escape to earn your first survivor badge.</p>
                ) : (
                  <div className="flex flex-wrap gap-3 text-sm text-stone-200">
                    {profile.achievements.map((a) => (
                      <span key={a} className="inline-flex items-center gap-1.5 border border-white/10 px-3 py-1.5 bg-[#090b0f]">
                        <Trophy className="w-3.5 h-3.5 text-amber-400" /> {a}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2.5 text-xs text-stone-300 border-t border-white/10 pt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={profile.isPublic}
                  onChange={(e) => onTogglePublic(e.target.checked)}
                  className="mt-0.5 accent-red-600"
                />
                <span>
                  Show my display name, section, and escape stats on the class leaderboard. Your email address is never shown publicly.
                </span>
              </label>
            </>
          )}

          {tab === 'history' && (
            signedInEmail ? (
              history.length === 0 ? (
                <p className="text-sm text-stone-500">No recorded matches yet.</p>
              ) : (
                <div className="divide-y divide-white/10 border border-white/10">
                  {history.map((m) => (
                    <div key={m.id} className="flex items-center justify-between px-4 py-3 text-xs bg-[#090b0f]">
                      <div>
                        <div className="text-stone-100 font-medium capitalize">
                          {m.mode === 'solo' ? 'Solo Practice' : `Room ${m.roomCode}`} · {m.outcome}
                        </div>
                        <div className="text-stone-400 mt-0.5">
                          {m.objectivesCompleted}/{m.totalObjectives} objectives · {m.playersCount} player{m.playersCount > 1 ? 's' : ''}
                        </div>
                      </div>
                      <div className="text-right font-mono-tabular text-stone-300">
                        <div>+{m.xpEarned} XP</div>
                        <div className="text-stone-500">{m.durationSec}s</div>
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <p className="text-sm text-stone-400">Sign in with Google to save and view your match history across devices.</p>
            )
          )}

          {tab === 'leaderboard' && (
            signedInEmail ? (
              board.length === 0 ? (
                <p className="text-sm text-stone-500">No public leaderboard entries yet.</p>
              ) : (
                <table className="w-full text-xs text-left border border-white/10">
                  <thead className="bg-[#090b0f] text-stone-400 border-b border-white/10">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Survivor</th>
                      <th className="px-3 py-2">Section</th>
                      <th className="px-3 py-2 text-right">Escapes</th>
                      <th className="px-3 py-2 text-right">XP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-stone-200">
                    {board.map((row, idx) => (
                      <tr key={row.uid}>
                        <td className="px-3 py-2 font-mono-tabular text-stone-400">{idx + 1}</td>
                        <td className="px-3 py-2 font-medium">{row.displayName}</td>
                        <td className="px-3 py-2 text-stone-400">{row.section}</td>
                        <td className="px-3 py-2 font-mono-tabular text-right">{row.escapes}</td>
                        <td className="px-3 py-2 font-mono-tabular text-right">{row.xp}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            ) : (
              <p className="text-sm text-stone-400">Sign in with Google to view the BSEE 1B class leaderboard.</p>
            )
          )}
        </div>
      </div>
    </div>
  );
}
