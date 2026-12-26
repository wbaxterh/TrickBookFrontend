import type { Trick, TrickList } from '@/types/trickbook';
import { sportLabel } from './riderFocus';

const levels = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];
const normalized = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
export const categoryFor = (sport: string) => (sport === 'mtb' ? 'MTB' : sportLabel(sport));
type Candidate = Trick & {
  progression?: { prerequisites?: { trickId: string; strength?: string }[] };
};

export function trickPlan(
  sports: string[],
  preferences: Record<string, string>,
  lists: TrickList[],
) {
  const items = lists.flatMap((list) => list.tricks || []);
  const ids = new Set(items.map((t) => t.trickipediaId).filter(Boolean));
  const landed = new Set(
    items
      .filter(
        (t) =>
          t.checked === 'Complete' ||
          t.checked === 'Completed' ||
          t.status === 'Landed' ||
          t.status === 'Mastered',
      )
      .map((t) => t.trickipediaId)
      .filter(Boolean),
  );
  const rows = items.map((t) => {
    const meta = t.notes?.match(
      /From Trickipedia:\s*(.+?)\s+-\s+(Beginner|Intermediate|Advanced|Expert)/i,
    );
    const category = normalized(meta?.[1] || '');
    const level = levels.findIndex(
      (l) => l.toLowerCase() === (t.difficulty || meta?.[2])?.toLowerCase(),
    );
    return {
      category,
      level,
      name: normalized(t.name || ''),
      active: t.checked === 'Learning' || t.status === 'Learning',
      done:
        t.checked === 'Complete' ||
        t.checked === 'Completed' ||
        t.status === 'Landed' ||
        t.status === 'Mastered',
    };
  });
  const categories = [...new Set(sports.map(categoryFor).filter((c): c is string => !!c))];
  const plans = categories.map((category) => {
    const sport = sports.find((s) => categoryFor(s) === category)!;
    const relevant = rows.filter(
      (r) => r.category === normalized(category) || (!r.category && categories.length === 1),
    );
    const explicit = levels.indexOf(preferences[sport]);
    const learning = relevant
      .filter((r) => r.active && r.level >= 0)
      .map((r) => r.level)
      .sort();
    const completed = relevant.filter((r) => r.done && r.level >= 0).map((r) => r.level);
    const baseline = Math.max(0, ...completed);
    const auto = learning.length
      ? learning[Math.floor((learning.length - 1) / 2)]
      : Math.min(3, baseline + Number(completed.filter((l) => l === baseline).length >= 3));
    return { category, difficulty: levels[explicit < 0 ? auto : explicit] };
  });
  return {
    plans: plans.length ? plans : [{ category: '', difficulty: 'Beginner' }],
    ids,
    landed,
    rows,
  };
}

export function explorePicks(
  catalog: Candidate[],
  plan: ReturnType<typeof trickPlan>,
  day = Math.floor(Date.now() / 86400000),
) {
  const seen = new Set<string>();
  const groups = plan.plans.map(({ category, difficulty }) => {
    const candidates = catalog.filter((t) => {
      if (
        !t._id ||
        !t.name ||
        !t.category ||
        t.difficulty !== difficulty ||
        (category && t.category !== category) ||
        plan.ids.has(t._id)
      )
        return false;
      const name = normalized(t.name);
      return !plan.rows.some(
        (r) => name === r.name && (!r.category || r.category === normalized(t.category)),
      );
    });
    const score = (t: Candidate) => {
      const required = t.progression?.prerequisites;
      if (!Array.isArray(required)) return 0;
      return required.reduce(
        (n, p) => n + (plan.landed.has(p.trickId) ? 4 : p.strength === 'required' ? -1 : 0),
        0,
      );
    };
    const start = day % (candidates.length || 1);
    return [...candidates.slice(start), ...candidates.slice(0, start)].sort(
      (a, b) => score(b) - score(a),
    );
  });
  const result: Trick[] = [];
  while (result.length < 4 && groups.some((group) => group.length)) {
    for (const group of groups) {
      const item = group.shift();
      if (!item || seen.has(item._id)) continue;
      seen.add(item._id);
      result.push(item);
      if (result.length === 4) break;
    }
  }
  return result;
}
