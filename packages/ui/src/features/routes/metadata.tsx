import type { MetadataField, Route } from '@routelens/core/model';
import { SourceLink } from '../../components/shared';
import type { OpenSource } from '../../components/shared';

export function MetadataInspector({
  route,
  fields,
  onOpen,
}: {
  route: Route;
  fields: MetadataField[];
  onOpen: OpenSource;
}) {
  const declarations = [...route.layouts, route.source]
    .map((source) => ({
      source,
      fields: fields.filter((field) => field.source.path === source.path),
    }))
    .filter((item) => item.fields.length);
  return (
    <section className="metadata" aria-label="Metadata Inspector">
      <p className="muted">
        {declarations.length
          ? 'Declarations in layout and page order. Generated values are not evaluated.'
          : 'No supported metadata declarations found in this page or its layouts.'}
      </p>
      {declarations.map((group) => (
        <div key={group.source.path}>
          <h3>
            <SourceLink source={group.source} onOpen={onOpen} />
          </h3>
          <dl>
            {group.fields.map(({ key, value, source }, i) => (
              <div key={i}>
                <dt>
                  <code>{key}</code>
                  <SourceLink source={source} onOpen={onOpen}>
                    Line {source.line}
                  </SourceLink>
                </dt>
                <dd>
                  {value === null ? (
                    <em className="muted">
                      {key === 'generateMetadata'
                        ? 'Runtime generator'
                        : 'Unresolved'}
                    </em>
                  ) : (
                    value || 'Empty string'
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </section>
  );
}
