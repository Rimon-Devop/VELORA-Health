import { link as pageLink } from '@/lib/url';
import { practitioners } from '@/data/catalog';
import { api, ensureDemo, messageOf, withQuery } from '@/lib/api';
import type { Slot } from '@/lib/api-types';
import { addDays, clinicDate, formatShortDay, formatTime, today } from '@/lib/time';

const label = (slot: Slot) => `${formatShortDay(slot.startAt)}, ${formatTime(slot.startAt)}`;

/** Filters on the practitioner directory. The page lists everyone without JavaScript. */
export function setupDirectory() {
  const form = document.querySelector<HTMLFormElement>('[data-filters]');
  const count = document.querySelector<HTMLElement>('[data-count]');
  const empty = document.querySelector<HTMLElement>('[data-empty]');
  const problem = document.querySelector<HTMLElement>('[data-problem]');
  if (!form || !count || !empty || !problem) return;
  const field = (name: string) => document.getElementById(`f-${name}`) as HTMLSelectElement;
  const cards = [...document.querySelectorAll<HTMLElement>('[data-person]')];
  let nextTimes: Map<string, Slot> | null = null;

  const read = () => ({
    service: field('service').value,
    location: field('location').value,
    when: field('when').value,
  });
  const fromUrl = () => {
    const params = new URLSearchParams(window.location.search);
    for (const name of ['service', 'location', 'when']) {
      const select = field(name);
      select.value = params.get(name) ?? '';
      if (select.selectedIndex < 0) select.value = '';
    }
  };

  async function apply() {
    const filter = read();
    problem!.hidden = true;
    if (filter.when && !nextTimes) {
      count!.textContent = 'Checking available times…';
      try {
        await ensureDemo();
        const { slots } = await api<{ slots: Slot[] }>('/availability/next');
        nextTimes = new Map(slots.map((slot) => [slot.practitionerId, slot]));
      } catch (error) {
        field('when').value = '';
        filter.when = '';
        problem!.textContent = `${messageOf(error)} Showing everyone, without the availability filter.`;
        problem!.hidden = false;
      }
    }
    const latest = filter.when ? addDays(today(), Number(filter.when)) : null;
    let shown = 0;
    for (const card of cards) {
      const person = practitioners.find((p) => p.id === card.dataset.person)!;
      const slot = nextTimes?.get(person.id);
      const visible =
        (!filter.service || person.services.some((s) => s === filter.service)) &&
        (!filter.location || person.location === filter.location) &&
        (!latest || (slot !== undefined && clinicDate(slot.startAt) <= latest));
      card.hidden = !visible;
      if (visible) shown++;
      const next = card.querySelector<HTMLElement>('[data-next]');
      if (next && nextTimes) {
        next.textContent = slot ? `Next: ${label(slot)}` : 'No times in the next three weeks';
        next.hidden = false;
      }
    }
    count!.textContent = shown === 1 ? '1 practitioner' : `${shown} practitioners`;
    empty!.hidden = shown > 0;
  }

  const changed = () => {
    window.history.replaceState(null, '', withQuery(window.location.pathname, read()));
    void apply();
  };
  form.addEventListener('change', changed);
  // The reset event fires before the fields change.
  form.addEventListener('reset', () => setTimeout(changed));
  form.addEventListener('submit', (event) => event.preventDefault());
  document.querySelector('[data-clear]')?.addEventListener('click', () => {
    form.reset();
    field('service').focus();
  });
  window.addEventListener('popstate', () => {
    fromUrl();
    void apply();
  });
  fromUrl();
  void apply();
}

/** "Check available times" on a practitioner profile. */
export function setupNextAvailable() {
  const box = document.querySelector<HTMLElement>('[data-next-available]');
  const list = box?.querySelector<HTMLElement>('[data-slot-list]');
  const button = box?.querySelector<HTMLButtonElement>('[data-check]');
  const person = practitioners.find((p) => p.id === box?.dataset.nextAvailable);
  if (!list || !button || !person) return;

  const say = (text: string) => {
    const p = document.createElement('p');
    p.textContent = text;
    list.replaceChildren(p);
  };
  button.addEventListener('click', async () => {
    button.disabled = true;
    say('Checking available times…');
    try {
      await ensureDemo();
      const { slots } = await api<{ slots: Slot[] }>(
        withQuery('/availability/next', { practitioner: person.id }),
      );
      if (slots.length === 0) return say('No example times are available in the next three weeks.');
      const ul = document.createElement('ul');
      ul.className = 'slot-links';
      for (const slot of slots) {
        const link = document.createElement('a');
        // Someone in two departments: open on the service step so the visitor decides which one.
        link.href = pageLink('/book', {
          service: person.services[0],
          practitioner: person.id,
          date: clinicDate(slot.startAt),
          slot: slot.id,
          step: person.services.length > 1 ? 1 : null,
        });
        link.textContent = label(slot);
        ul.appendChild(document.createElement('li')).appendChild(link);
      }
      list.replaceChildren(ul);
    } catch (error) {
      say(messageOf(error));
    } finally {
      button.disabled = false;
    }
  });
}
