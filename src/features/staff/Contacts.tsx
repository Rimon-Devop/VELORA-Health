import { link } from '@/lib/url';
import { useLoad } from '@/features/shared/hooks';
import { Problem } from '@/features/shared/ui';
import { api, messageOf } from '@/lib/api';
import type { ContactSummary } from '@/lib/api-types';
import { Frame } from './Frame';
import { Panel } from './parts';

export default function Contacts() {
  return (
    <Frame title="Demo contacts" intro="Synthetic administrative profiles only.">
      <Content />
    </Frame>
  );
}

function Content() {
  const { data, error, reload } = useLoad('contacts', async (signal) => {
    return (await api<{ contacts: ContactSummary[] }>('/staff/contacts', { signal })).contacts;
  });
  if (error) return <Problem onRetry={reload}>{messageOf(error)}</Problem>;
  if (!data) return <p className="loading">Loading contacts…</p>;
  return (
    <Panel
      title="Profiles"
      note="These are the only identities in the demo. Contact details and health information are not stored."
    >
      <table className="records records--plain">
        <caption className="sr-only">Demo contacts</caption>
        <thead>
          <tr>
            <th scope="col">Profile</th>
            <th scope="col" className="num">
              Upcoming
            </th>
            <th scope="col" className="num">
              All appointments
            </th>
            <th scope="col">
              <span className="sr-only">Link</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {data.map((c) => (
            <tr key={c.id}>
              <th scope="row">{c.alias}</th>
              <td className="num">{c.upcoming}</td>
              <td className="num">{c.total}</td>
              <td>
                <a className="row-link" href={link('/staff/appointments', { contact: c.id })}>
                  View<span className="sr-only"> appointments for {c.alias}</span>
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
