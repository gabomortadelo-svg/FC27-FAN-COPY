import { Check, Gift, Sparkles, Coins, Award } from 'lucide-react';
import { REWARDS_CATALOG } from '../game/ui_data';

interface RewardsScreenProps {
  claimedRewardIds: string[];
  coins: number;
  clubLevel: number;
  clubXp: number;
  budgetM: number;
  onClaimReward: (rewardId: string) => void;
}

export function RewardsScreen({
  claimedRewardIds,
  coins,
  clubLevel,
  clubXp,
  budgetM,
  onClaimReward,
}: RewardsScreenProps) {
  const claimedSet = new Set(claimedRewardIds);
  const xpProgress = Math.min(100, Math.round(((clubXp % 1000) / 1000) * 100));
  const pendingCount = REWARDS_CATALOG.filter((r) => !claimedSet.has(r.id)).length;

  return (
    <section className="screen-enter w-full max-w-6xl mx-auto px-4 sm:px-6 pb-8 pt-2">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#f5c542]">
            Centro de Premios
          </div>
          <h2 className="font-display font-black text-3xl sm:text-4xl text-white leading-none mt-0.5">
            Recompensas FC 27
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="panel-fc rounded-sm px-4 py-2 flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#f5c542]" />
            <span className="font-mono-num text-sm font-bold text-white">{coins.toLocaleString('es-ES')}</span>
          </div>
          <div className="panel-fc rounded-sm px-4 py-2 flex items-center gap-2">
            <Award className="w-4 h-4 text-[#2ef296]" />
            <span className="text-xs font-bold text-slate-200">Nivel {clubLevel}</span>
            <div className="w-16 h-1.5 bg-white/10 rounded-sm overflow-hidden">
              <div className="h-full bg-[#2ef296]" style={{ width: `${xpProgress}%` }} />
            </div>
          </div>
          <div className="panel-fc rounded-sm px-4 py-2 text-xs font-mono-num font-bold text-[#2ef296]">
            {budgetM.toFixed(1)} M€
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {REWARDS_CATALOG.map((rew) => {
          const claimed = claimedSet.has(rew.id);
          return (
            <article
              key={rew.id}
              data-testid={`reward-card-${rew.id}`}
              className={`rounded-sm p-5 flex flex-col justify-between border transition-all ${
                claimed
                  ? 'panel-fc-soft border-white/10 opacity-75'
                  : 'panel-fc-strong border-[#2ef296]/55 shadow-[0_0_24px_rgba(46,242,150,0.12)]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#f5c542]">
                    {rew.category}
                  </span>
                  {claimed ? (
                    <Check className="w-5 h-5 text-[#2ef296]" />
                  ) : (
                    <Sparkles className="w-5 h-5 text-[#2ef296]" />
                  )}
                </div>

                <h3 className="font-display font-black text-2xl text-white leading-tight">
                  {rew.title}
                </h3>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  {rew.description}
                </p>

                <div className="grid grid-cols-3 gap-2 mt-4">
                  <div className="bg-black/35 rounded-sm p-2 text-center">
                    <div className="font-mono-num text-sm font-bold text-[#f5c542]">+{rew.coins}</div>
                    <div className="text-[10px] text-slate-400">Monedas</div>
                  </div>
                  <div className="bg-black/35 rounded-sm p-2 text-center">
                    <div className="font-mono-num text-sm font-bold text-[#2ef296]">+{rew.xp}</div>
                    <div className="text-[10px] text-slate-400">XP Club</div>
                  </div>
                  <div className="bg-black/35 rounded-sm p-2 text-center">
                    <div className="font-mono-num text-sm font-bold text-cyan-300">+{rew.budgetM ?? 0}M</div>
                    <div className="text-[10px] text-slate-400">Fichajes</div>
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={claimed}
                onClick={() => onClaimReward(rew.id)}
                data-testid={`claim-reward-${rew.id}`}
                className={`mt-5 w-full py-2.5 rounded-sm font-display font-extrabold text-lg uppercase tracking-wider flex items-center justify-center gap-2 transition-colors ${
                  claimed
                    ? 'bg-white/10 text-slate-400 cursor-default'
                    : 'bg-[#2ef296] hover:bg-[#49f7a6] text-[#041016]'
                }`}
              >
                {claimed ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Reclamada</span>
                  </>
                ) : (
                  <>
                    <Gift className="w-4 h-4" />
                    <span>Reclamar Premio</span>
                  </>
                )}
              </button>
            </article>
          );
        })}
      </div>

      <p className="text-xs text-slate-400 mt-4">
        {pendingCount > 0
          ? `${pendingCount} recompensa${pendingCount === 1 ? '' : 's'} disponible${pendingCount === 1 ? '' : 's'} para reclamar.`
          : 'Has reclamado todas las recompensas disponibles.'}
      </p>
    </section>
  );
}
