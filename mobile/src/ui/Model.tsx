import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { YoungerEngine } from '../younger/YoungerEngine';
import { isYounger } from '../config/experience';
import { GameEngine } from '../engine/GameEngine';
import type { Category, Mode } from '../engine/rules';
import type { GameView, Profile, Session, Status } from '../engine/types';
import { getRepository } from '../data/native';

import type { Repository } from '../data/Repository';
interface Model {
  repo: Repository; player: Profile | undefined; selectPlayer(p: Profile): void;
  engine: GameEngine | null; young: YoungerEngine | null; startYoung():void; view: GameView | null; error: string; clearError(): void; retrySave(): void;
  start(category: Category, mode: Mode, development?: boolean): void;
  activate(): void; finish(status: Exclude<Status, 'running'>): void; refresh(): void; reduced: boolean; setReduced(value: boolean): void;
}
const Context = createContext<Model | null>(null);
export const useModel = () => { const model = useContext(Context); if (!model) throw new Error('App is not ready.'); return model; };
export function ModelProvider({ repo, children, persist }: { repo: Repository; children: React.ReactNode; persist?(session: Session): void }) {
  const engineRef = useRef<GameEngine | YoungerEngine | null>(null);
  const [young,setYoung] = useState<YoungerEngine|null>(null);
  const [engine, setEngine] = useState<GameEngine | null>(null);
  const [view, setView] = useState<GameView | null>(null), [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [playerKey, setPlayerKey] = useState(repo.setting('lastPlayer'));
  const [reduced, setReducedState] = useState(repo.setting('reduced') !== 'false');
  const save = () => { const e = engineRef.current; if (e) { try { if (persist) persist(e.session); else repo.save(e.session); setError(current => current ? "" : current); } catch (err) { setError(String(err)); } } };
  const refresh = React.useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => {
    let previousRevision = -1, lastSave = 0, lastRender = 0;
    let previousEngine: GameEngine | YoungerEngine | null = null;
    const timer = setInterval(() => {
      const e = engineRef.current; if (!e) return;
      if (e !== previousEngine) { previousEngine = e; previousRevision = -1; lastSave = 0; lastRender = 0; }
      if (e.view.phase === 'finished' && previousRevision === e.view.revision) return;
      try {
        e.tick(); const now = performance.now();
        if (now - lastSave >= 1000 || (e.view.phase as string) === 'finished' || previousRevision !== e.view.revision && e.view.phase === 'result') { save(); lastSave = now; }
        if (previousRevision !== e.view.revision || now - lastRender >= 250) { setView({ ...e.view }); previousRevision = e.view.revision; lastRender = now; }
      } catch (err) { e.finish('interrupted'); save(); setView({ ...e.view }); setError(String(err)); }
    }, 20);
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') {

        const e = engineRef.current; if (e && e.view.phase !== 'finished') { e.finish('interrupted'); save(); setView({ ...e.view }); refresh(); }
      }
    });
    return () => { clearInterval(timer); sub.remove(); if (engineRef.current?.view.phase !== 'finished') { engineRef.current?.finish('interrupted'); save(); } };
    // Repository and ref are stable throughout the provider lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo, persist]);
  // Board frame updates must not re-read profiles from SQLite.
  const player = React.useMemo(() => {
    void revision;
    return repo.profiles().find(p => p.key === playerKey);
  }, [repo, playerKey, revision]);
  return <Context.Provider value={{ repo, player, view, engine, young, error, retrySave: save, clearError: () => setError(''),
    reduced, setReduced(value) { repo.setting('reduced', String(value)); setReducedState(value); },
    selectPlayer(p) { repo.setting('lastPlayer', p.key); setPlayerKey(p.key); refresh(); }, refresh,
    start(category, mode, development) {
      if (!player) throw new Error('Choose a player first.');
      if(category==='pyramid')throw new Error('Use the younger-player journey for pyramid play.');
      if(isYounger(player.age))throw new Error('Use the younger-player journey.');
      if (engineRef.current?.view.phase !== 'finished') { engineRef.current?.finish('exited'); save(); }
      let seed = 624;
      const dev = __DEV__ && !!development;
      engineRef.current = new GameEngine({ id: randomUUID(), playerKey: player.key, category, mode,
        progress: player.progress[`${category}:${mode}`], deferStart: true, clock: { now: () => performance.now(), wall: Date.now },
        ...(dev ? { development: true, durationMs: 30000, timingScale: 0.1,
          random: () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; },
          sequence: (count: number) => Array.from({ length: count }, (_, i) => i + 1) } : {}) });
      setYoung(null); setEngine(engineRef.current); save(); setView({ ...engineRef.current.view });
    },
    startYoung(){
      if(!player)throw new Error('Choose a player first.');
      if(engineRef.current?.view.phase!=='finished'){engineRef.current?.finish('exited');save();}
      const next=new YoungerEngine({id:randomUUID(),playerKey:player.key,clock:{now:()=>performance.now(),wall:Date.now},progress:player.adaptive});
      engineRef.current=next;setEngine(null);setYoung(next);save();setView({...next.view});
    },
    activate() { const e = engineRef.current; if (e?.view.phase === 'ready') { e.start(); save(); setView({ ...e.view }); } },
    finish(status) { const e = engineRef.current; if (!e) return; e.finish(status); save(); setView({ ...e.view }); refresh(); },
  }}>{children}</Context.Provider>;
}
export { getRepository };




