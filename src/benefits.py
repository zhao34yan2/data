"""公开规则与个人已获权益分开保存。fixed 是需核对余额的固定配额。"""
from uuid import uuid4


def fixed(name, category, total, note, yearly=False):
    return dict(name=name,category=category,total=total,note=note,cycle='year' if yearly else 'once')


CATALOG = {
    'hx': dict(
        title='华夏优享白金', bank='华夏银行', name='优享白金信用卡',
        source='https://creditcard.hxb.com.cn/creditcard/cpzx/cpjs/hxbjxl/2026081622322492842/index.shtml',
        intro='2026 年活动 · 激活并出首期账单后 30 日内发放，自获取日起 1 年有效。华彩生活 → 权益平台 → 卡权益。请核对到账日期与剩余次数。',
        fixed=[
            dict(fixed('全球机场贵宾厅','出行',6,'机场 6 次或境内高铁 12 次，仅登记一种。'),alternative='境内高铁贵宾厅',altTotal=12),
            fixed('汽车代驾','用车',4,'每次 50 公里。'),
            fixed('境内机场速通','出行',3,'限境内机场。'),
            fixed('高端健身五选一','运动',2,'酒店泳健、室内滑雪、室外滑雪、马术、滑冰共用次数。'),
            fixed('洁牙护理','健康',2,'通过权益平台预约。'),
            fixed('分期利率 4 折券','金融',2,'主卡人民币账单或灵活分期，至少 3 期，每次限用 1 张。'),
        ],
        rules=[
            dict(name='加油 / 充电券',category='用车',note='2026-04-17 至 12-31，银联渠道月累计满 2,888 元，次日 14:30 起限量领，合计每月限 2 张。指定加油满 200 减 40 或充电满 40 减 15。'),
            dict(name='新户微信立减金',category='购物',note='2026 年首次核卡新户，90 天内完成 2 笔各满 99 元，达标后分次领取 12 张 20 元券，每 30 天限领 1 张。'),
            dict(name='云闪付随机减',note='2026-01-04 至 12-31，每天 10:00–23:59，指定线上支付满 30 元随机减，最高 88 元，每日 1 次，限量。'),
            dict(name='年费优惠',note='2026 年新户主卡首年 680 元，存量客户可用 380 元加 2 万积分。次年可于年费产生后 3 个月内用 5 万积分兑换，或连续 6 个账单月各满 5,000 元计积分交易，第 7 个账单月退还。'),
        ]),
    'psbc': dict(
        title='邮储鼎致白金 · 银联单标', bank='邮储银行', name='鼎致白金卡（银联单标卡）',
        source='https://www.psbc.com/cn/grfw/xyk/xxplzq/xykqjf/jdxl/202610/P020260715626646969795.doc',
        intro='主卡 · 2026 年 7 月版专属礼遇。固定次数按自然年更新，可在邮储银行 App 核对。接送服务另按达标发放。',
        fixed=[
            fixed('机场 / 高铁贵宾室','出行',6,'本人使用，每周最多预约 2 次。',True),
            fixed('机场 CIP 快速安检','出行',8,'仅限主卡本人，每周最多使用 2 次。',True),
            fixed('专家号预约陪诊 / 专家咨询','健康',2,'两种服务共用次数，本人或父母、配偶、子女可用，每周最多预约 2 次。',True),
            fixed('口腔护理','健康',1,'限本人使用。',True),
            fixed('同城酒后代驾','用车',6,'每次 40 公里内，每周最多预约 2 次。',True),
            fixed('代办年检','用车',1,'本人名下符合条件的车辆，不含检测费用。',True),
        ],
        rules=[
            dict(name='机场 / 高铁站接送',category='出行',note='自然月主卡消费满 15,000 元，次日发 1 次，限 60 公里。每月最多 1 次，每年最多 2 次，年底清零。按入账计，不含分期，扣除退货。',cap=2),
            dict(name='非事故道路救援',note='全年不限次，每周最多预约 2 次，限本人指定的符合条件的车辆。'),
            dict(name='积分及年费',note='生日月消费、办理分期享双倍积分。主卡年费 2,600 元，新客激活 3 个月内消费满 58,000 元（不含分期）可返首年年费；次年入账 50 个自然日内可用 20 万积分兑换。'),
        ]),

    'bob': dict(
        title='北京银行乐驾白金', bank='北京银行',name='乐驾白金卡',
        source='https://www.bankofbeijing.com.cn/creditcard/second/listtiming/info?column=1554276591172055040&content=2126123484737097730&type=time',
        intro='2026-12-01 至 2027-11-30 达标礼。达标次月 1 日 10:00 至 25 日在掌上京彩 → 我的 → 我的权益 → 活动专区限量领取。取现、退货、冲正、分期等不计。',
        fixed=[],
        rules=[
            dict(name='机场接送机',category='出行',note='自然月消费满 30,000 元，次月可抢 1 份，每月共 500 份，活动期每人限 2 份。领取后 3 个自然月有效。',cap=2),
            dict(name='酒后代驾',category='用车',note='自然月消费满 10,000 元，次月可抢 1 份，每月共 800 份，活动期每人限 4 份。领取后 1 个自然月有效。',cap=4),
        ]),
}


def pending_perks(code, card_id):
    for rule in CATALOG[code]['fixed']:
        fields = {k:rule[k] for k in ('name','category','total','note','cycle')}
        yield dict(**fields,id=str(uuid4()),card=card_id,start='',end='',openingUsed=None)
