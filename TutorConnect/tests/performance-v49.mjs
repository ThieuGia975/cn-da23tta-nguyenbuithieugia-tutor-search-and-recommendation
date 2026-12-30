import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { writeFileSync } from 'node:fs';
assert.equal(process.env.TC_RUN_ISOLATED, '1');
assert.match(process.env.DB_NAME || '', /^tc23_\d+_\d+$/);
assert.equal(process.env.DB_HOST, '127.0.0.1');
const url = new URL(process.env.TC_URL);
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && url.pathname === '/');
const { db, tx, one, write } = await import('../backend/dist/db.js');
const criteria = {
  subjectIds: [1],
  mode: 'online',
  budget: 200000,
  must: ['subject', 'mode', 'budget'],
  rankingMode: 'criteria',
};
const rows = [];
const percentile = (samples, p) =>
  samples.slice().sort((a, b) => a - b)[Math.ceil(p * samples.length) - 1];
async function call(path, body) {
  const start = performance.now();
  const reply = await fetch(
    url.origin + '/api' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {},
  );
  const json = await reply.json();
  const ms = performance.now() - start;
  assert.equal(reply.status, 200);
  return { ms, json };
}
async function measure(label, catalog) {
  for (const path of ['/tutors?subjectId=1', '/recommend']) {
    const body = path === '/recommend' ? criteria : undefined;
    await call(path, body);
    for (const concurrency of [1, 5]) {
      const start = performance.now(),
        samples = [];
      for (let i = 0; i < 5; i += concurrency) {
        const responses = await Promise.all(
          Array.from({ length: concurrency }, () => call(path, body)),
        );
        for (const { ms, json } of responses) {
          samples.push(ms);
          if (body) {
            assert.ok(
              json.items.length &&
                json.items.every(
                  (t) =>
                    t.approved &&
                    t.subjectIds.includes(1) &&
                    t.price <= 200000 &&
                    t.mode !== 'offline',
                ),
            );
            assert.equal(json.poolTruncated, catalog > 300);
          }
          rows.push({ label, catalog, path, concurrency, ms });
        }
      }
      console.log(
        JSON.stringify({
          label,
          catalog,
          path,
          concurrency,
          n: samples.length,
          p50: percentile(samples, 0.5),
          p95: percentile(samples, 0.95),
          throughput: 5 / ((performance.now() - start) / 1000),
        }),
      );
    }
  }
}
try {
  const small = Number(
    (
      await one(
        "SELECT COUNT(*) n FROM tutors t JOIN users u ON u.UserID=t.UserID WHERE t.Status='approved' AND u.IsActive=1",
      )
    ).n,
  );
  await measure('base', small);
  await tx(async (cx) => {
    for (let i = 0; i < 335; i++) {
      const u = await write(
        "INSERT INTO users(FullName,Email,PasswordHash,Role) VALUES(?,?,?,'tutor')",
        ['Fixture tutor ' + i, 'fixture-perf-' + i + '@example.test', 'disabled-fixture-only'],
        cx,
      );
      const t = await write(
        "INSERT INTO tutors(UserID,Headline,City,TeachingMode,HourlyRate,ExperienceYears,Status,AvgRating,ReviewCount,ViewCount) VALUES(?,?,'Trà Vinh','online',?,5,'approved',4.5,2,?)",
        [u.insertId, 'Fixture Toán', 100000 + (i % 10) * 10000, i % 50],
        cx,
      );
      await write('INSERT INTO tutor_subjects(TutorID,SubjectID) VALUES(?,1)', [t.insertId], cx);
      await write('INSERT INTO tutor_grades(TutorID,GradeID) VALUES(?,9)', [t.insertId], cx);
      await write(
        "INSERT INTO tutor_availability(TutorID,DayOfWeek,Slot) VALUES(?,2,'evening')",
        [t.insertId],
        cx,
      );
    }
  });
  const large = Number(
    (
      await one(
        "SELECT COUNT(*) n FROM tutors t JOIN users u ON u.UserID=t.UserID WHERE t.Status='approved' AND u.IsActive=1",
      )
    ).n,
  );
  await measure('scale', large);
  if (process.env.TC_PERF_OUTPUT)
    writeFileSync(
      process.env.TC_PERF_OUTPUT,
      JSON.stringify(
        {
          samples: rows,
          environment: {
            node: process.version,
            database: (await one('SELECT VERSION() version')).version,
            mode: 'isolated HTTP loopback, criteria-only, synthetic records, no Python',
          },
          protocol:
            'one warmup per endpoint/scale; five measured requests at concurrency 1 and 5; p95 nearest-rank; no sustained-load or WAN claims',
        },
        null,
        2,
      ),
    );
} finally {
  await db.end();
}
