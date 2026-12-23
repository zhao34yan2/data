import tempfile
import unittest
from pathlib import Path
from uuid import uuid4
from unittest.mock import patch
import json
from backup import Backups, Problem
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

    def test_payment_locks_billing_period(self):
        bill = str(uuid4())
        self.data['bills'].append(dict(id=bill,card=self.c,period='2024-01',due='2024-02-07',amount=10000))
        self.data['payments'].append(dict(id=str(uuid4()),bill=bill,day='2024-02-01',amount=100))
        original = app.ledger(self.state)
        self.data['bills'][0]['period']='2024-02'
        with self.assertRaisesRegex(ValueError,'已有还款'):
            app.ledger(dict(rev=original['rev'],data=self.data))
        self.assertEqual(app.ledger(),original)

    def test_alias_duplicate(self):
        card=self.data['cards'][0]
        card['bank']='招商银行'
        self.data['cards'].append(dict(card,id=str(uuid4()),bank='招行'))
        with self.assertRaisesRegex(ValueError,'相同尾号'):
            app.ledger(self.state)

    @patch('backup.Cloud')
    def test_offline_backup_resumes_on_restart(self, cloud):
        app.ledger(self.state)
        first = Backups(app.DATABASE,app.backup_data)
        first.save(directory='test-folder')
        upload = cloud.return_value.roundtrip
        upload.side_effect = Problem('offline')
        with self.assertRaises(Problem):
            first.run()
        snapshot = first.status()['latest']
        raw = (first.local/snapshot).read_bytes()
        self.assertEqual(json.loads(raw),{'format':'kaji-v1','data':self.data})
        self.assertIsNone(first.status()['cloud'])
        upload.side_effect = None
        second = Backups(app.DATABASE,app.backup_data)
        second.run()
        upload.assert_called_with(snapshot,raw,'test-folder')
        self.assertEqual(second.status()['uploaded'],snapshot)
        second.run()
        self.assertEqual(upload.call_count,2)
        second.action('disconnect')
        second.run(force=True)
        self.assertEqual(upload.call_count,2)


if __name__=='__main__':
    unittest.main()
