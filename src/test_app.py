import tempfile
import unittest
from pathlib import Path
from uuid import uuid4
import app


class LedgerTest(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        original = app.BASE, app.DATABASE
        self.addCleanup(setattr, app, 'BASE', original[0])
        self.addCleanup(setattr, app, 'DATABASE', original[1])
        app.BASE = Path(root.name)
        app.DATABASE = app.BASE / 'test.db'
        self.state = app.ledger()
        self.data = self.state['data']
        self.c = str(uuid4())
        self.data['cards'].append(dict(id=self.c,bank='测试银行',name='测试卡',tail='1234',
             limit=0,statement=31,due=7,fee=0,feeDate='',theme=2))

    def test_period_and_quota(self):
        p = dict(id=str(uuid4()),card=self.c,category='出行',name='接送机',start='2023-01-01',
                 end='2025-12-31',cycle='year',total=1,note='')
        self.data['perks'].append(p)
        for d in ['2023-12-31','2024-01-01']:
            self.data['uses'].append(dict(id=str(uuid4()),perk=p['id'],day=d))
        app.validate(self.data)
        self.data['uses'].append(dict(id=str(uuid4()),perk=p['id'],day='2024-02-29'))
        with self.assertRaisesRegex(ValueError,'次数不足'):
            app.validate(self.data)
        p['cycle']='month'
        app.validate(self.data)
        p['end']='2024-02-28'
        with self.assertRaisesRegex(ValueError,'有效期'):
            app.validate(self.data)

    def test_opening_balance_and_yearly_reset(self):
        from benefits import pending_perks
        self.data['cards'][0].update(tail='',statement=None,due=None,fee=None,limit=None)
        p = next(pending_perks('psbc',self.c))
        self.data['perks'].append(p)
        app.validate(self.data)
        self.data['uses'].append(dict(id=str(uuid4()),perk=p['id'],day='2024-12-31'))
        with self.assertRaisesRegex(ValueError,'核对'):
            app.validate(self.data)
        p.update(start='2024-01-01',openingUsed=p['total'])
        with self.assertRaisesRegex(ValueError,'次数不足'):
            app.validate(self.data)
        self.data['uses'][0]['day']='2025-01-01'
        app.validate(self.data)
        self.data['cards'][0]['tail']='123'
        with self.assertRaisesRegex(ValueError,'后四位'):
            app.validate(self.data)

    def test_stale_and_invalid_restore(self):
        ok=app.ledger(self.state)
        with self.assertRaisesRegex(ValueError,'其他窗口'):
            app.ledger(self.state)
        self.data['bills'].append(dict(id=str(uuid4()),card='missing',period='2024-01',due='2024-02-01',amount=100))
        with self.assertRaisesRegex(ValueError,'关联记录'):
            app.ledger(dict(rev=ok['rev'],data=self.data,restore=True))
        self.assertEqual(app.ledger(),ok)


if __name__=='__main__':
    unittest.main()
