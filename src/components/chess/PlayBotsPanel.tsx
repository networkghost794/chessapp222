import { useEffect, useState } from "react";
import { Crown, Play, User, Bot as BotIcon, Trash2, Lock } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";
import { cn } from "@/lib/utils";
import { botDisplayIdentity, useImmersive } from "@/lib/immersive";
import {
  loadBots,
  subscribeBots,
  getActiveBotId,
  setActiveBotId,
  deleteBot,
  type BotConfig,
  type BotCategory,
} from "@/lib/botStore";
import { useUiSettings, visibleTiers, label } from "@/lib/appSettings";
import { TimeControlPicker } from "./TimeControlPicker";
import {
  fetchChampionshipData,
  getReigningChampion,
  subscribeChampionship,
} from "@/lib/championshipStore";

export type SideChoice = "white" | "black" | "random";

/** Chess.com-style bot picker: showcase portrait, tier accordions, 5-col grid, win crowns. */
export function PlayBotsPanel({
  colorChoice,
  setColorChoice,
  onPlay,
}: {
  colorChoice: SideChoice;
  setColorChoice: (c: SideChoice) => void;
  onPlay: () => void;
}) {
  const { user, isOwner } = useAuth();
  const [immersive] = useImmersive();
  const [bots, setBots] = useState<BotConfig[]>([]);
  const [activeId, setActive] = useState<string | null>(null);
  const [open, setOpen] = useState<BotCategory | null>(null);
  const ui = useUiSettings();
  const tiers = visibleTiers(ui);
  const [beaten, setBeaten] = useState<Set<string>>(new Set());
  const [reigningId, setReigningId] = useState<string>(() => getReigningChampion().botId);

  useEffect(() => {
    const refresh = () => {
      setBots(loadBots());
      setActive(getActiveBotId());
    };
    refresh();
    const unsubBots = subscribeBots(refresh);
    void fetchChampionshipData().then((d) => setReigningId(d.reigning.botId));
    const unsubChamp = subscribeChampionship(() => setReigningId(getReigningChampion().botId));
    return () => {
      unsubBots();
      unsubChamp();
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    supabase
      .from("bot_stats")
      .select("bot_id,wins")
      .eq("user_id", user.id)
      .gt("wins", 0)
      .then(({ data }) => setBeaten(new Set((data ?? []).map((r) => String(r.bot_id)))));
  }, [user]);

  const active = bots.find((b) => b.id === activeId) ?? null;

  // Open the tier of the selected bot (or the first non-empty tier) on load.
  useEffect(() => {
    if (open || bots.length === 0) return;
    setOpen(active?.category ?? bots[0].category);
  }, [bots, active, open]);

  const pick = (b: BotConfig) => {
    setActiveBotId(b.id);
    setActive(b.id);
  };
  const ident = active ? botDisplayIdentity(active, immersive) : null;

  return (
    <div className="bot-picker flex flex-col rounded-lg bg-card border border-border/60 overflow-hidden h-full md:max-h-[calc(100dvh-5rem)]">
      <div className="flex items-center justify-center gap-2 py-3 border-b border-border/60 bg-secondary/30">
        <BotIcon className="w-5 h-5 text-primary" />
        <span className="font-extrabold">{label(ui, "playBots.title")}</span>
      </div>

      {/* Showcase — no box, character floats on the panel */}
      <div className="px-5 pt-4 pb-3">
        {active ? (
          <>
            <div className="h-[168px] max-w-[220px] flex items-end">
              {active.avatar ? (
                <img
                  src={active.avatar}
                  alt={active.name}
                  className="h-full w-auto max-w-full object-contain object-bottom drop-shadow-[0_8px_14px_rgba(0,0,0,0.4)]"
                />
              ) : (
                <User className="h-full w-auto text-muted-foreground/60" />
              )}
            </div>
            <div className="mt-2 flex items-center gap-2 flex-wrap">
              <span className="font-bold text-lg">{ident?.name}</span>
              <span className="text-muted-foreground">{active.elo}</span>
              {active.country && !immersive && ui.showFlags !== false && (
                <span className="text-lg leading-none">{active.country}</span>
              )}
              {beaten.has(active.id) && ui.showCrowns !== false && (
                <Crown className="w-4 h-4 text-[color:var(--sim-ok)] fill-current" />
              )}
              {active.id === reigningId && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/40 shadow-[0_0_10px_rgba(245,158,11,0.25)] inline-flex items-center gap-1">
                  <Crown className="w-3 h-3 text-amber-400 fill-amber-400" /> WORLD CHAMPION
                </span>
              )}
            </div>
            {active.quote && ui.showQuotes !== false && (
              <p className="text-xs text-muted-foreground mt-1 line-clamp-2">“{active.quote}”</p>
            )}
          </>
        ) : (
          <div className="text-sm text-muted-foreground py-8 text-center">
            {label(ui, "playBots.empty")}
          </div>
        )}
      </div>

      {/* Tiers */}
      <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-2">
        {tiers.map((section) => {
          // Hide Personal category from public visitors
          if (section.value === "Personal") {
            const hasAccess =
              user &&
              (isOwner || bots.some((b) => b.category === "Personal" && b.createdBy === user.id));
            if (!hasAccess) return null;
          }

          const list = bots
            .filter((b) => {
              if (b.category !== section.value) return false;
              if (section.value === "Personal") {
                return isOwner || b.createdBy === user?.id;
              }
              return true;
            })
            .sort((a, b) => a.orderIndex - b.orderIndex);

          // If it's the Personal tier and no bots exist yet, only show if owner
          if (section.value === "Personal" && list.length === 0 && !isOwner) {
            return null;
          }

          const isOpen = open === section.value;
          const cover = list[0]?.avatar;

          const cardStyleClass = {
            classic: "bg-background/40 border border-border/40",
            glass: "bg-white/5 backdrop-blur-md border border-white/10 shadow-lg",
            gold: "bg-gradient-to-b from-amber-500/10 via-background/40 to-background/60 border border-amber-500/40",
            cyber: "bg-slate-900 border border-cyan-500/50 shadow-[0_0_8px_rgba(6,182,212,0.2)]",
            minimal: "bg-muted/20 border border-border/60",
          }[ui.cardStyle ?? "classic"];

          return (
            <div key={section.value} className="rounded-md bg-secondary/40">
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : section.value)}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-left"
              >
                {!isOpen && (
                  <span className="h-9 w-9 shrink-0">
                    {cover ? (
                      <img src={cover} alt="" className="h-full w-full object-contain" />
                    ) : null}
                  </span>
                )}
                <span className="font-bold flex-1 flex items-center gap-1.5">
                  {section.value === "Personal" && <Lock className="w-3.5 h-3.5 text-warning" />}
                  {section.label}
                </span>
                <span className="text-xs text-muted-foreground">{list.length} bots</span>
              </button>
              {isOpen && (
                <div
                  className="bot-picker-grid grid gap-2 px-3 pb-3"
                  style={{ gridTemplateColumns: `repeat(${ui.gridColumns}, minmax(0, 1fr))` }}
                >
                  {list.length === 0 && (
                    <div className="col-span-full p-3 rounded-lg border border-dashed border-border/70 bg-background/40 text-center space-y-1.5">
                      <div className="text-xs text-muted-foreground flex items-center justify-center gap-1.5 font-medium">
                        <Lock className="w-3.5 h-3.5 text-warning" />
                        No personal bots created yet.
                      </div>
                      {isOwner && (
                        <Link
                          to="/studio"
                          className="inline-flex items-center gap-1 text-xs font-bold text-warning hover:underline"
                        >
                          Create Personal Bot in Studio →
                        </Link>
                      )}
                    </div>
                  )}
                  {list.map((b) => {
                    const sel = b.id === activeId;
                    const isChamp = b.id === reigningId;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => pick(b)}
                        onDoubleClick={() => {
                          pick(b);
                          onPlay();
                        }}
                        title={`${botDisplayIdentity(b, immersive).name} (${b.elo})${isChamp ? " · WORLD CHAMPION" : ""}`}
                        className={cn(
                          "group relative aspect-square rounded-md overflow-hidden ring-2 transition",
                          cardStyleClass,
                          sel
                            ? "ring-success"
                            : isChamp
                              ? "ring-amber-500/80 shadow-[0_0_12px_rgba(245,158,11,0.35)]"
                              : "ring-transparent hover:ring-border",
                          ui.accentGlow && "shadow-[0_0_12px_rgba(234,179,8,0.25)]",
                        )}
                      >
                        {b.avatar ? (
                          <img src={b.avatar} alt={b.name} className="h-full w-full object-cover" />
                        ) : (
                          <User className="w-1/2 h-1/2 m-auto mt-[25%] text-muted-foreground" />
                        )}
                        {isChamp && (
                          <span
                            title="Reigning World Champion"
                            className="absolute top-1 left-1 px-1 py-0.5 rounded bg-amber-500/90 text-black text-[8px] font-black tracking-tight inline-flex items-center gap-0.5 shadow"
                          >
                            <Crown className="w-2.5 h-2.5 fill-black" /> WC
                          </span>
                        )}
                        {!isChamp && b.category === "Personal" && (
                          <span className="absolute top-1 left-1 h-4 w-4 rounded bg-background/80 text-warning grid place-items-center shadow-sm">
                            <Lock className="w-2.5 h-2.5" />
                          </span>
                        )}
                        {ui.showElo !== false && (
                          <span className="absolute bottom-1 right-1 text-[9px] font-mono px-1 rounded bg-background/80 text-muted-foreground font-semibold">
                            {b.elo}
                          </span>
                        )}
                        {beaten.has(b.id) && ui.showCrowns !== false && (
                          <Crown className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-4 h-4 text-[color:var(--sim-ok)] fill-current drop-shadow" />
                        )}
                        {isOwner && (
                          <span
                            role="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (confirm(`Delete ${b.name}?`)) deleteBot(b.id);
                            }}
                            className="absolute top-0.5 right-0.5 grid [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 place-items-center h-5 w-5 rounded bg-background/80"
                          >
                            <Trash2 className="w-3 h-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Launch bar */}
      <div className="border-t border-border/60 p-3 space-y-2.5 bg-secondary/20">
        <TimeControlPicker compact />
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { v: "white" as const, label: "White" },
            { v: "random" as const, label: "Random" },
            { v: "black" as const, label: "Black" },
          ].map((o) => (
            <button
              key={o.v}
              type="button"
              onClick={() => setColorChoice(o.v)}
              className={cn(
                "text-xs font-semibold py-2 rounded-md border transition-colors",
                colorChoice === o.v
                  ? "bg-success/15 border-success text-success"
                  : "bg-secondary/40 border-border/60 text-muted-foreground hover:bg-secondary",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={!active}
          onClick={onPlay}
          className="w-full h-14 rounded-lg bg-success text-primary-foreground text-xl font-extrabold shadow-[0_4px_0_0_color-mix(in_oklab,var(--color-success)_60%,black)] hover:brightness-110 active:translate-y-0.5 disabled:opacity-50 flex items-center justify-center gap-2"
        >
          <Play className="w-5 h-5 fill-current" /> {label(ui, "playBots.play")}
        </button>
      </div>
    </div>
  );
}
