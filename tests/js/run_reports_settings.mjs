import * as S from "../../web/reports/settings.js";

let failures = 0;

function check(name, actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures += 1;
    console.error(`FAIL ${name}: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`);
  }
}

check("rung equity pct", S.RUNG_EQUITY_PCT, [8, 13, 21]);
check("rung triggers", S.RUNG_TRIGGERS_PCT, [null, -23.6, -38.2]);
check("rung net tp", S.RUNG_NET_TP_PCT, [8, 5, 3]);
check("atr period", S.ATR_PERIOD, 14);
check("atr multiplier", S.ATR_MULTIPLIER, 2.5);
check("benchmark ticker", S.BENCHMARK_TICKER, "VWCE.DE");
check("benchmark close gap", S.BENCHMARK_MAX_CLOSE_GAP_DAYS, 7);
check("tax rate", S.TAX_RATE, 0.1);
check("min net profit", S.MIN_NET_PROFIT_EUR, 15);
check("escalation step", S.ESCALATION_STEP_PCT, 1);
check("escalation period", S.ESCALATION_PERIOD_DAYS, 30);
check("equity cap", S.EQUITY_CAP_PCT, 33);
check("no fixed EUR rungs exported", "RUNG_AMOUNTS_EUR" in S, false);
check("no fixed cumulative EUR exported", "RUNG_CUMULATIVE_EUR" in S, false);
check("no configured budget exported", "MAX_LADDER_BUDGET_EUR" in S, false);

const d = S.defaultSettings();
check("default rungEquityPct", d.rungEquityPct, [8, 13, 21]);
check("default rungTriggersPct", d.rungTriggersPct, [null, -23.6, -38.2]);
check("default rungNetTpPct", d.rungNetTpPct, [8, 5, 3]);
check("default atrPeriod", d.atrPeriod, 14);
check("default atrMultiplier", d.atrMultiplier, 2.5);
check("default benchmarkTicker", d.benchmarkTicker, "VWCE.DE");
check("default benchmarkMaxCloseGapDays", d.benchmarkMaxCloseGapDays, 7);
check("default rungAmountsEur is null", d.rungAmountsEur, null);
check("default has no maxLadderBudgetEur", "maxLadderBudgetEur" in d, false);
check("default minNetProfitEur", d.minNetProfitEur, 15);
check("default screenerStaleHours", d.screenerStaleHours, 18);

d.rungEquityPct.push(99);
check("defaultSettings returns a fresh copy", S.defaultSettings().rungEquityPct, [8, 13, 21]);

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("all reports settings checks pass");
