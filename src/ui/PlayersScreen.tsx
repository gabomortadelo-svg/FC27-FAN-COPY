import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCw, ShoppingBag } from 'lucide-react';
import {
  mountLivePlayerShowcase,
  renderPlayerCardPortrait,
  type KitPalette,
  type LiveShowcaseHandle,
} from '../game/player_portrait_renderer';
import type { ClubInfo, PlayerProfile } from '../game/types';

interface PlayersScreenProps {
  squad: PlayerProfile[];
  market: PlayerProfile[];
  budgetM: number;
  homeClub?: ClubInfo;
  onBuyPlayer: (playerId: string) => void;
  onOpenTactics: () => void;
}

type FilterTab = 'squad' | 'market' | 'all';

export function PlayersScreen({
  squad,
  market,
  budgetM,
  homeClub,
  onBuyPlayer,
  onOpenTactics,
}: PlayersScreenProps) {
  const [filter, setFilter] = useState<FilterTab>('squad');
  const [selectedId, setSelectedId] = useState<string>(squad[0]?.id ?? market[0]?.id ?? '');

  const kit: KitPalette = useMemo(
    () => ({
      primaryColor: homeClub?.primaryColor ?? '#e11d48',
      secondaryColor: homeClub?.secondaryColor ?? '#f8fafc',
      gkColor: homeClub?.gkColor ?? '#f59e0b',
    }),
    [homeClub],
  );

  const items: Array<{ player: PlayerProfile; isMarket: boolean }> = useMemo(() => {
    const raw: Array<{ player: PlayerProfile; isMarket: boolean }> =
      filter === 'squad'
        ? squad.map((player) => ({ player, isMarket: false }))
        : filter === 'market'
          ? market.map((player) => ({ player, isMarket: true }))
          : [
              ...squad.map((player) => ({ player, isMarket: false })),
              ...market.map((player) => ({ player, isMarket: true })),
            ];
    const seen = new Set<string>();
    return raw.filter((item) => {
      if (seen.has(item.player.id)) return false;
      seen.add(item.player.id);
      return true;
    });
  }, [filter, market, squad]);

  const selectedItem =
    items.find((it) => it.player.id === selectedId) ?? items[0] ?? null;

  // Render crisp cached 3D bust portraits for EVERY tile via one shared offscreen WebGL context
  const [portraits, setPortraits] = useState<Record<string, string>>({});
  useEffect(() => {
    const next: Record<string, string> = {};
    for (const { player } of items) {
      const url = renderPlayerCardPortrait(player, kit);
      if (url) next[player.id] = url;
    }
    setPortraits((prev) => ({ ...prev, ...next }));
  }, [items, kit]);

  // Single massive interactive live 3D waist-up showcase filling the right half (PS5 EA FC Emerald style!)
  const showcaseRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<LiveShowcaseHandle | null>(null);

  useEffect(() => {
    const el = showcaseRef.current;
    if (!el || !selectedItem) return;
    if (!handleRef.current) {
      handleRef.current = mountLivePlayerShowcase(el, selectedItem.player, kit);
    } else {
      handleRef.current.updatePlayer(selectedItem.player, kit);
    }
  }, [selectedItem, kit]);

  useEffect(() => {
    return () => {
      handleRef.current?.dispose();
      handleRef.current = null;
    };
  }, []);

  const canAfford = selectedItem ? budgetM >= selectedItem.player.valueM : false;

  return (
    <section
      className="screen-enter relative w-full h-full overflow-hidden"
      style={{
        background:
          'linear-gradient(125deg, #06211c 0%, #0b3c31 38%, #0d4b3c 55%, #07221c 82%, #040d0c 100%)',
      }}
    >
      {/* Subtle diagonal studio light beams mirroring PS5 EA FC squad showcase */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 55% 75% at 72% 48%, rgba(46, 242, 150, 0.20) 0%, rgba(16, 185, 129, 0.08) 45%, transparent 72%), linear-gradient(115deg, transparent 22%, rgba(255,255,255,0.04) 36%, transparent 48%)',
        }}
      />

      <div className="relative z-10 w-full max-w-[1540px] mx-auto h-full px-5 sm:px-10 pt-2 pb-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* LEFT COLUMN: Metadata table + Filter tabs + Clean 3-column 3D Portrait Grid */}
        <div className="lg:col-span-5 xl:col-span-5 flex flex-col min-h-0">
          {/* PS5 Metadata Rows */}
          <div className="border-t border-white/15 mb-4 text-xs sm:text-[13px]">
            {[
              ['Género', 'EQ. MASCULINOS'],
              ['Liga', 'LIGA MONUMENTAL'],
              ['Equipo', (homeClub?.name ?? 'ATLÉTICO DEL SOL').toUpperCase()],
              ['Presupuesto', `${budgetM.toFixed(1)} M€`],
            ].map(([k, v]) => (
              <div
                key={k}
                className="grid grid-cols-12 py-1.5 border-b border-white/12 items-center"
              >
                <span className="col-span-5 text-slate-300/80 font-medium">{k}</span>
                <span
                  className={`col-span-7 font-display font-extrabold tracking-wider ${
                    k === 'Presupuesto' ? 'text-[#f5c542] font-mono-num' : 'text-white'
                  }`}
                >
                  {v}
                </span>
              </div>
            ))}
          </div>

          {/* Filter Tabs */}
          <div className="flex items-center gap-2 mb-3 shrink-0">
            {(['squad', 'market', 'all'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3.5 py-1.5 rounded-sm text-xs font-extrabold uppercase tracking-wider border transition-colors cursor-pointer ${
                  filter === tab
                    ? 'bg-[#2ef296] text-[#041016] border-[#2ef296]'
                    : 'bg-black/25 text-slate-100 border-white/15 hover:border-white/35'
                }`}
              >
                {tab === 'squad'
                  ? `Plantilla (${squad.length})`
                  : tab === 'market'
                    ? `Mercado (${market.length})`
                    : 'Todos'}
              </button>
            ))}
          </div>

          {/* Clean 3-Column PS5 Player Tile Grid (matching Reference Image 2!) */}
          <div className="grid grid-cols-3 gap-2.5 overflow-y-auto fc-scroll pr-1 pb-2 flex-1 min-h-0">
            {items.map(({ player, isMarket }) => {
              const isSelected = selectedItem?.player.id === player.id;
              const portraitUrl = portraits[player.id];

              return (
                <button
                  key={`${isMarket ? 'mkt' : 'sq'}-${player.id}`}
                  type="button"
                  onClick={() => setSelectedId(player.id)}
                  data-testid={`player-card-${player.id}`}
                  className={`group relative rounded-md p-2 flex flex-col items-center text-center transition-all duration-150 cursor-pointer border ${
                    isSelected
                      ? 'bg-gradient-to-b from-white/25 via-[#2ef296]/18 to-black/45 border-[#e2e8f0]/85 shadow-[0_0_24px_rgba(46,242,150,0.28)] scale-[1.02]'
                      : 'bg-black/20 border-white/8 hover:bg-white/10 hover:border-white/25'
                  }`}
                >
                  {/* Tile top row: Portrait + OVR/POS */}
                  <div className="w-full flex items-center justify-between gap-1">
                    <div className="relative w-14 h-16 sm:w-16 sm:h-[72px] shrink-0 overflow-hidden rounded-sm">
                      {portraitUrl ? (
                        <img
                          src={portraitUrl}
                          alt={`Vista 3D de ${player.shortName}`}
                          className="w-full h-full object-contain object-bottom drop-shadow-[0_4px_10px_rgba(0,0,0,0.5)]"
                        />
                      ) : (
                        <div
                          className="w-11 h-11 mt-2 mx-auto rounded-full flex items-center justify-center font-display font-black text-sm"
                          style={{ backgroundColor: player.skinTone, color: '#070b11' }}
                        >
                          {player.shortName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>

                    <div className="text-right leading-none pr-0.5">
                      <div
                        className={`font-display font-black text-2xl sm:text-3xl tabular-nums ${
                          isSelected ? 'text-white' : 'text-[#2ef296]'
                        }`}
                      >
                        {player.ovr}
                      </div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-200/90 mt-0.5">
                        {player.position}
                      </div>
                    </div>
                  </div>

                  {/* Player Short Name */}
                  <div className="w-full mt-1.5 pt-1 border-t border-white/10 flex items-center justify-between text-[11px]">
                    <span className="font-bold text-white truncate">{player.shortName}</span>
                    {isMarket && (
                      <span className="font-mono-num text-[#f5c542] font-bold ml-1 shrink-0">
                        {player.valueM}M
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* RIGHT COLUMN: GIANT LIVE 3D WAIST-UP HERO SHOWCASE (exact PS5 EA FC Emerald aesthetic!) */}
        {selectedItem && (
          <div className="lg:col-span-7 xl:col-span-7 relative flex flex-col justify-end min-h-[420px] lg:min-h-0 overflow-hidden rounded-lg">
            {/* Top subtle rotate hint */}
            <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded bg-black/35 border border-white/15 text-[11px] font-bold uppercase tracking-wider text-slate-100 pointer-events-none">
              <RotateCw className="w-3.5 h-3.5 text-[#2ef296]" />
              <span>Arrastra para girar 3D</span>
            </div>

            {/* Live interactive 3D hero player filling entire stage */}
            <div
              ref={showcaseRef}
              className="absolute inset-0 z-10 cursor-grab active:cursor-grabbing"
              data-testid="live-3d-player-showcase"
            />

            {/* Subtle bottom vignette so overlaid PS5 stats remain ultra readable */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-56 z-20"
              style={{
                background:
                  'linear-gradient(to top, rgba(4, 13, 12, 0.94) 0%, rgba(4, 13, 12, 0.65) 55%, transparent 100%)',
              }}
            />

            {/* Bottom PS5 Player Rating Watermark + Name + RIT/TIR/PAS/REG/DEF/FÍS Strip */}
            <div className="relative z-30 px-6 sm:px-8 pb-5 pt-4 pointer-events-none">
              <div className="flex items-end gap-4 mb-2">
                <div className="font-display font-black text-7xl sm:text-8xl leading-none text-white/30 select-none">
                  {selectedItem.player.ovr}
                </div>
                <div className="pb-1">
                  <div className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#2ef296]">
                    {selectedItem.player.position} · #{selectedItem.player.number} ·{' '}
                    {selectedItem.player.nationality}
                  </div>
                  <h2 className="font-display font-black text-4xl sm:text-6xl uppercase tracking-tight text-white leading-none drop-shadow">
                    {selectedItem.player.name}
                  </h2>
                </div>
              </div>

              <div className="flex flex-wrap items-end justify-between gap-4 border-t border-white/15 pt-3">
                <div className="grid grid-cols-6 gap-4 sm:gap-7 font-mono-num">
                  {[
                    ['RIT', selectedItem.player.stats.pac],
                    ['TIR', selectedItem.player.stats.sho],
                    ['PAS', selectedItem.player.stats.pas],
                    ['REG', selectedItem.player.stats.dri],
                    ['DEF', selectedItem.player.stats.def],
                    ['FÍS', selectedItem.player.stats.phy],
                  ].map(([label, val]) => (
                    <div key={String(label)} className="text-left">
                      <div className="text-[11px] font-bold uppercase tracking-widest text-slate-300/80">
                        {label}
                      </div>
                      <div
                        className={`font-display font-black text-3xl sm:text-4xl leading-none mt-0.5 ${
                          Number(val) >= 85 ? 'text-[#2ef296]' : 'text-white'
                        }`}
                      >
                        {val}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Interactive Action Button */}
                <div className="pointer-events-auto">
                  {selectedItem.isMarket ? (
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onBuyPlayer(selectedItem.player.id)}
                      className={`px-5 py-2.5 rounded-sm text-xs sm:text-sm font-black uppercase tracking-wider flex items-center gap-2 transition-colors cursor-pointer ${
                        canAfford
                          ? 'bg-[#2ef296] text-[#041016] hover:bg-[#52ffa9]'
                          : 'bg-white/10 text-white/40 cursor-not-allowed'
                      }`}
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>Fichar · {selectedItem.player.valueM} M€</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenTactics}
                      className="px-5 py-2.5 rounded-sm text-xs sm:text-sm font-black uppercase tracking-wider bg-white/12 hover:bg-[#2ef296] text-white hover:text-[#041016] border border-white/25 hover:border-[#2ef296] transition-colors cursor-pointer"
                    >
                      Ir a Táctica
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
