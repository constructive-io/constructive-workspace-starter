import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import {
  useWorkspaceDrawers,
  type DrawerInjectedProps,
} from '@constructive-workspace/chrome/drawers';
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  FileImage,
  FileText,
  FolderOpen,
  PanelRight,
} from 'lucide-react';

const files = [
  {
    name: 'Launch brief.pdf',
    format: 'PDF document',
    size: '2.4 MB',
    kind: 'PDF',
    icon: FileText,
    modified: 'May 21, 2026',
  },
  {
    name: 'Cover art.png',
    format: 'PNG image',
    size: '860 KB',
    kind: 'PNG',
    icon: FileImage,
    modified: 'May 20, 2026',
  },
  {
    name: 'Release notes.md',
    format: 'Markdown document',
    size: '14 KB',
    kind: 'MD',
    icon: FileText,
    modified: 'May 19, 2026',
  },
] as const;

function fileDrawer(index: number) {
  const file = files[index] ?? files[0];
  return {
    id: `hello.files.detail.${index}`,
    title: file.name,
    description: 'File details',
    Component: FileDetails,
    props: { file, index },
  };
}

function FileDetails({
  file,
  index,
}: {
  file: (typeof files)[number];
  index: number;
}) {
  const drawers = useWorkspaceDrawers();
  const properties = [
    ['Type', file.format],
    ['Size', file.size],
    ['Modified', file.modified],
    ['Bucket', 'Launch assets'],
  ];

  return (
    <div className="space-y-6 p-6">
      <div className="flex min-h-44 flex-col items-center justify-center gap-3 rounded-lg border bg-muted/50">
        <span className="grid size-14 place-items-center rounded-xl border bg-card text-info-foreground shadow-xs">
          <file.icon aria-hidden="true" className="size-6" strokeWidth={1.5} />
        </span>
        <Badge
          variant="outline"
          className="border-primary/20 bg-primary/8 text-info-foreground"
        >
          {file.kind}
        </Badge>
      </div>

      <section aria-label="File information">
        <h3 className="text-sm font-semibold">File information</h3>
        <dl className="mt-2 divide-y border-y">
          {properties.map(([label, value]) => (
            <div
              key={label}
              className="flex justify-between gap-3 py-3 text-sm"
            >
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-right font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="outline" onClick={() => drawers.pop()}>
          <ArrowLeft aria-hidden="true" /> All files
        </Button>
        <Button
          variant="secondary"
          onClick={() =>
            drawers.replaceTop(fileDrawer((index + 1) % files.length))
          }
        >
          Next file <ArrowRight aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

function FileList({ card }: DrawerInjectedProps) {
  return (
    <div className="space-y-4 p-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">Files</h3>
        <Badge variant="outline" className="text-muted-foreground">
          {files.length} items
        </Badge>
      </div>
      <ul className="divide-y overflow-hidden rounded-lg border">
        {files.map((file, index) => (
          <li key={file.name}>
            <Button
              variant="ghost"
              className="h-auto w-full justify-start gap-3 rounded-none p-3 text-left focus-visible:ring-inset"
              onClick={() => card.push(fileDrawer(index))}
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-info-foreground">
                <file.icon aria-hidden="true" className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{file.name}</span>
                <span className="block text-xs font-normal text-muted-foreground">
                  {file.format} · {file.size}
                </span>
              </span>
              <ChevronRight
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground"
              />
            </Button>
          </li>
        ))}
      </ul>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Select a file to open its details without leaving the bucket.
      </p>
    </div>
  );
}

export default function Files() {
  const drawers = useWorkspaceDrawers();

  return (
    <div className="m-auto flex max-w-sm flex-col items-center gap-4 px-6 py-8 text-center">
      <span className="grid size-12 place-items-center rounded-xl border bg-muted/50 text-info-foreground">
        <FolderOpen aria-hidden="true" className="size-5" />
      </span>
      <div className="space-y-1.5">
        <h3 className="text-xl font-semibold tracking-tight">Launch assets</h3>
        <p className="text-sm text-muted-foreground">
          Browse a sample bucket and inspect a file in a drawer without leaving
          your workspace.
        </p>
      </div>
      <Button
        variant="secondary"
        onClick={() =>
          drawers.push({
            id: 'hello.files.bucket',
            title: 'Launch assets',
            description: 'Sample bucket',
            Component: FileList,
          })
        }
      >
        <PanelRight aria-hidden="true" /> Browse files
      </Button>
    </div>
  );
}
