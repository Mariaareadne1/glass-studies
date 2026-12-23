import { useEffect, useRef, useState } from 'react';
import { PresentationContext } from '../../app/presentation';
import { BLOCK_PATTERNS, LOOKS, lookStore, patternStore } from '../../glass/looks';
import { useStore } from '../../state/persistence';
import type { StudyDef } from '../../app/studies';
import type { Theme } from '../../app/theme';
import type { EnvironmentKind } from '../../glass/types';

const ENVS: { id: EnvironmentKind; label: string }[] = [
  { id: 'pearl', label: 'Pearl' },
  { id: 'midnight', label: 'Midnight' },
  { id: 'atmosphere', label: 'Atmosphere' },
  { id: 'optics', label: 'Optics test' },
];

interface FocusViewProps {
  study: StudyDef;
  theme: Theme;
  onClose: () => void;
}

export function FocusView({ study, theme, onClose }: FocusViewProps) {
  const [env, setEnv] = useState<EnvironmentKind>(() => {
    const q = new URLSearchParams(window.location.search).get('env');
    return ENVS.some((e) => e.id === q) ? (q as EnvironmentKind) : theme === 'dark' ? 'midnight' : 'pearl';
  });
  const backRef = useRef<HTMLButtonElement>(null);
  const look = useStore(lookStore);
  const pattern = useStore(patternStore);

  useEffect(() => {
    backRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className={study.looks ? 'focus focus--looks' : 'focus'} role="dialog" aria-modal="true" aria-labelledby="focus-title" data-env={env}>
      <div className="focus__bar">
        <button ref={backRef} type="button" className="back" onClick={onClose}>
          <span aria-hidden="true">←</span> Collection
        </button>
        <h2 className="focus__title" id="focus-title">
          <span>{study.num}</span>
          {study.title}
        </h2>
        <div className="chip-row" role="radiogroup" aria-label="Backdrop">
          {ENVS.map((e) => (
            <button key={e.id} type="button" role="radio" className="chip" aria-checked={env === e.id} onClick={() => setEnv(e.id)}>
              {e.label}
            </button>
          ))}
        </div>
      </div>
      <div className="focus__stage">
        <div className="focus__frame">
          <PresentationContext.Provider value="focus">
            <study.Component env={env} />
          </PresentationContext.Provider>
        </div>
      </div>
      <div className="focus__foot">
        <div>
          {study.looks && (
            <div className="look-switch">
              <div className="chip-row" role="radiogroup" aria-label="Surface">
                {LOOKS.map((l) => (
                  <button key={l.id} type="button" role="radio" className="chip" aria-checked={look === l.id} title={l.hint} onClick={() => lookStore.set(l.id)} data-testid={`look-${l.id}`}>
                    {l.label}
                  </button>
                ))}
              </div>
              {look === 'block' && (
                <div className="chip-row" role="radiogroup" aria-label="Block face">
                  {BLOCK_PATTERNS.map((p) => (
                    <button key={p.id} type="button" role="radio" className="chip" aria-checked={pattern === p.id} onClick={() => patternStore.set(p.id)} data-testid={`pattern-${p.id}`}>
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
              <p className="look-switch__hint">{LOOKS.find((l) => l.id === look)?.hint}</p>
            </div>
          )}
          <p>{study.detail}</p>
          {study.capabilities && study.capabilities.length > 0 && (
            <ul className="capabilities" aria-label="What this study does">
              {study.capabilities.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
        </div>
        {study.stores.length > 0 && (
          <button type="button" className="text-button" onClick={() => study.stores.forEach((s) => s.reset())}>
            Reset study
          </button>
        )}
      </div>
    </div>
  );
}
