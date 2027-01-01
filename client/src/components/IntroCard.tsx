import { useEffect, useState } from 'react';

interface IntroStep {
  title: string;
  body: string;
}

const STEPS: IntroStep[] = [
  {
    title: 'The view from the station',
    body: 'The window shows Earth from where the space station is right now, by day or by night. Drag to look around. The Map shows the same moment flat, with the path it has flown and the next 3 hours.',
  },
  {
    title: 'Can I see it tonight?',
    body: 'Set your place under Sky tonight. Umbra works out when the station is sunlit while your sky is dark, which is when you can see it with your own eyes.',
  },
  {
    title: 'Know where to look',
    body: 'Every pass comes with a sky chart: where it appears, how high it climbs and where it goes, among the stars you will see. You need no telescope: it looks like a bright, steady star moving fast.',
  },
  {
    title: 'Leave it open',
    body: 'The longer the tab stays open, the more it records: distance flown, countries crossed, sunrises and sunsets. The track you have seen is kept between visits.',
  },
];

interface IntroCardProps {
  onFinish: () => void;
}

/** A small first-visit walkthrough, advanced by explicit clicks. Reopen it any time from the help button. */
export function IntroCard({ onFinish }: IntroCardProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const step = STEPS[stepIndex];
  const isLast = stepIndex === STEPS.length - 1;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onFinish();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onFinish]);

  const next = () => {
    if (isLast) onFinish();
    else setStepIndex((i) => i + 1);
  };

  return (
    <div className="intro" role="dialog" aria-label="Welcome to Umbra">
      <p className="quiet">
        {stepIndex + 1} of {STEPS.length}
      </p>
      <h2>{step.title}</h2>
      <p>{step.body}</p>
      <div className="btn-row">
        <button type="button" className="btn btn--quiet" onClick={onFinish}>
          Skip
        </button>
        <button type="button" className="btn" onClick={next}>
          {isLast ? 'Start tracking' : 'Next'}
        </button>
      </div>
    </div>
  );
}
