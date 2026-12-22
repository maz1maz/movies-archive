"""آزمون بازیابی نسخه‌ی پشتیبان فیلم‌ها در SQLite موقت، بدون نوشتن فایل."""
import gzip
import json
import sqlite3
import sys
from pathlib import Path

payload = json.loads(gzip.decompress(sys.stdin.buffer.read()))
films = payload['films']
if not films or len(films) != payload['count']:
    raise ValueError('Invalid archive count')
db = sqlite3.connect(':memory:')
schema = (Path(__file__).resolve().parents[1] / 'schema.sql').read_text('utf8')
db.executescript(schema[schema.index('CREATE TABLE IF NOT EXISTS films ('):].split('\n);', 1)[0] + '\n);')
fields = [row[1] for row in db.execute('pragma table_info(films)')]
if any(set(f) - set(fields) for f in films):
    raise ValueError('Unknown backup columns')
def encode(value):
    return json.dumps(value, ensure_ascii=False) if isinstance(value, (dict, list)) else value
with db:
    for film in films:
        if not film.get('id'):
            raise ValueError('Missing film ID')
        names = [f for f in fields if f in film]
        cols = ','.join('"' + f + '"' for f in names)
        marks = ','.join('?' for _ in names)
        db.execute(f'INSERT INTO films ({cols}) VALUES ({marks})', [encode(film[f]) for f in names])
if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
    raise ValueError('Integrity check failed')
if set(row[0] for row in db.execute('select id from films')) != {str(f['id']) for f in films}:
    raise ValueError('Restored IDs differ')
print(json.dumps(dict(date=payload['backedUpAt'], restored=len(films), integrity='ok',
    extra_columns=sorted(set().union(*(f.keys() for f in films))-set(fields)))))
