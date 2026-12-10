import { Button } from '@constructive-io/ui/button';
import { Card, CardContent } from '@constructive-io/ui/card';
import { Input } from '@constructive-io/ui/input';
import {
  ProgressiveCardStack,
  useProgressiveCardNavigation,
  useProgressiveCardState,
} from '@constructive-workspace/chrome/progressive-card-stack';
import {
  ArrowDown,
  ArrowRight,
  Braces,
  Database,
  GitBranch,
  Radio,
  Table2,
  Workflow,
} from 'lucide-react';

const steps = [
  {
    id: 'receive',
    name: 'Receive events',
    operation: 'Source',
    icon: Radio,
    input: 'Webhooks',
    output: 'Raw events',
    description: 'Capture incoming events from connected sources.',
  },
  {
    id: 'normalize',
    name: 'Normalize records',
    operation: 'Transform',
    icon: Braces,
    input: 'Raw events',
    output: 'Normalized records',
    description: 'Map the incoming payload to the workspace schema.',
  },
  {
    id: 'route',
    name: 'Route by type',
    operation: 'Branch',
    icon: GitBranch,
    input: 'Normalized records',
    output: 'Routed records',
    description: 'Send validated records to the appropriate branch.',
  },
  {
    id: 'store',
    name: 'Store records',
    operation: 'Write',
    icon: Database,
    input: 'Routed records',
    output: 'Stored records',
    description: 'Write matching records to the event store.',
  },
  {
    id: 'preview',
    name: 'Preview output',
    operation: 'Inspect',
    icon: Table2,
    input: 'Stored records',
    output: 'Result set',
    description: 'Review the records emitted by the pipeline.',
  },
];

function Inspector({ index, onNext }: { index: number; onNext: () => void }) {
  const step = steps[index]!;
  const next = steps[index + 1];
  const [note, setNote] = useProgressiveCardState<string>('note', '');
  return (
    <CardContent className="space-y-5 py-5">
      <div className="flex items-center gap-3">
        <span className="rounded-xl bg-primary/10 p-2.5 text-primary">
          <step.icon className="size-4" aria-hidden />
        </span>
        <div>
          <p className="text-sm font-medium">{step.operation}</p>
          <p className="font-mono text-xs text-muted-foreground">
            Step {index + 1} of {steps.length}
          </p>
        </div>
      </div>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {step.description}
      </p>
      <dl className="grid grid-cols-2 gap-3 rounded-xl bg-muted/60 p-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Input</dt>
          <dd>{step.input}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Output</dt>
          <dd>{step.output}</dd>
        </div>
      </dl>
      <label className="block space-y-2 text-sm font-medium">
        <span>Draft note</span>
        <Input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="What should I check?"
        />
      </label>
      {next ? (
        <Button
          onClick={onNext}
          className="w-full justify-between group-data-[position=position-2]/progressive:border-transparent group-data-[position=position-2]/progressive:bg-secondary group-data-[position=position-2]/progressive:text-secondary-foreground group-data-[position=position-2]/progressive:shadow-none group-data-[position=position-2]/progressive:hover:bg-secondary/80 group-data-[position=position-2]/progressive:focus-visible:ring-muted-foreground/35"
        >
          Open {next.name.toLowerCase()} <ArrowRight aria-hidden />
        </Button>
      ) : (
        <Button
          variant="outline"
          onClick={onNext}
          className="w-full justify-between"
        >
          Expand result set <ArrowRight aria-hidden />
        </Button>
      )}
    </CardContent>
  );
}

export default function Flow() {
  const { entries, push, pop, popTo } = useProgressiveCardNavigation();
  const open = (index: number, opener?: HTMLElement) => {
    const step = steps[index];
    if (!step) {
      push({
        id: 'results',
        title: 'Result set',
        description: 'Output from the event pipeline',
        rules: [
          { when: { parent: 'preview' }, policy: { layout: 'breakout' } },
        ],
        content: (
          <CardContent className="space-y-4 py-6">
            <p className="text-sm text-muted-foreground">Sample output</p>
            <pre className="overflow-auto rounded-xl bg-muted/70 p-4 text-sm">
              {JSON.stringify(
                [{ id: 'evt_102', type: 'created', status: 'stored' }],
                null,
                2
              )}
            </pre>
          </CardContent>
        ),
      });
      return;
    }
    push({
      id: step.id,
      title: step.name,
      opener,
      description: 'Event pipeline',
      policy: {
        backdrop:
          step.id === 'normalize'
            ? 'dim'
            : step.id === 'preview'
              ? 'viewport-dim'
              : 'none',
        width:
          index % 2 === 0 ? 320 : { preferred: 'flex', min: 320, max: 370 },
      },
      content: <Inspector index={index} onNext={() => open(index + 1)} />,
    });
  };

  return (
    <ProgressiveCardStack
      entries={entries}
      onBack={pop}
      onPeek={popTo}
      gap={10}
      className="rounded-xl"
    >
      <div className="h-full overflow-auto rounded-xl bg-muted/45 p-4 [background-image:radial-gradient(--theme(--color-border)_1px,transparent_1px)] [background-size:17px_17px] sm:p-6 dark:bg-background">
        <div className="mx-auto max-w-4xl">
          <div className="mb-7 flex items-center gap-3">
            <span className="rounded-xl bg-background p-2.5 shadow-sm">
              <Workflow className="size-5 text-primary" aria-hidden />
            </span>
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Workspace / Flows
              </p>
              <h2 className="text-lg font-semibold tracking-tight">
                Event pipeline
              </h2>
            </div>
          </div>
          <div className="flex w-fit max-w-full flex-col">
            {steps.map((step, index) => (
              <div key={step.id}>
                {index > 0 && (
                  <ArrowDown
                    className="my-1 ml-5 size-4 text-muted-foreground"
                    aria-hidden
                  />
                )}
                <Card size="sm" className="w-56 max-w-full gap-0 p-0">
                  <Button
                    variant="ghost"
                    className="h-auto w-full justify-start gap-3 px-3 py-2.5 text-left"
                    onClick={(event) => open(index, event.currentTarget)}
                  >
                    <span className="rounded-lg bg-primary/10 p-2 text-primary">
                      <step.icon className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {step.name}
                      </span>
                      <span className="block text-xs font-normal text-muted-foreground">
                        {step.operation}
                      </span>
                    </span>
                    <ArrowRight
                      className="size-3.5 text-muted-foreground"
                      aria-hidden
                    />
                  </Button>
                </Card>
              </div>
            ))}
          </div>
        </div>
      </div>
    </ProgressiveCardStack>
  );
}
