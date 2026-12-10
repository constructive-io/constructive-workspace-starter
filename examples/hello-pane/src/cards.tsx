import { Badge } from '@constructive-io/ui/badge';
import {
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@constructive-io/ui/card';
import { StatTile } from '@constructive-io/ui/workspace-kit';
import { PaneCard } from '@constructive-workspace/chrome/pane-card';
import { ChartNoAxesColumn, CircleCheck, Layers3 } from 'lucide-react';

const stats = [
  {
    label: 'Reviewed',
    value: '24',
    hint: 'Across 3 collections',
    icon: Layers3,
  },
  {
    label: 'Ready',
    value: '18',
    hint: 'Approved for handoff',
    icon: CircleCheck,
  },
  {
    label: 'Completion',
    value: '75%',
    hint: 'Of reviewed items',
    icon: ChartNoAxesColumn,
  },
];

const reviews = [
  { title: 'Navigation and tabs', detail: 'Workspace shell', ready: true },
  { title: 'Card layouts', detail: 'Components', ready: true },
  { title: 'Empty states', detail: 'Content patterns', ready: false },
];

export default function Cards() {
  return (
    <PaneCard className="@container mx-auto w-full max-w-3xl gap-5">
      <CardHeader>
        <p className="text-2xs font-semibold tracking-wider text-info-foreground uppercase">
          Sample data
        </p>
        <CardTitle>
          <h3 className="text-xl">Design review</h3>
        </CardTitle>
        <CardDescription>
          Progress and recent reviews for the workspace design kit.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 @lg:grid-cols-3">
        {stats.map((stat) => (
          <PaneCard appearance="inset" key={stat.label}>
            <CardContent>
              <StatTile {...stat} />
            </CardContent>
          </PaneCard>
        ))}
      </CardContent>
      <CardContent>
        <PaneCard appearance="inset">
          <CardHeader>
            <CardTitle>
              <h4>Recent reviews</h4>
            </CardTitle>
            <CardDescription>
              Latest updates across collections.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {reviews.map(({ title, detail, ready }) => (
                <li
                  key={title}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{title}</p>
                    <p className="text-xs text-muted-foreground">{detail}</p>
                  </div>
                  <Badge
                    variant="outline"
                    className={
                      ready
                        ? 'border-primary/20 bg-primary/8 text-info-foreground'
                        : 'bg-muted/60 text-muted-foreground'
                    }
                  >
                    {ready ? 'Ready' : 'In review'}
                  </Badge>
                </li>
              ))}
            </ul>
          </CardContent>
          <CardFooter className="border-t text-xs text-muted-foreground">
            Showing the latest {reviews.length} reviews
          </CardFooter>
        </PaneCard>
      </CardContent>
    </PaneCard>
  );
}
