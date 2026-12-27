---
status: superseded by 0003
---

# Reports page benchmark reads published candles

The reports page compares the account's money-weighted return (XIRR of Cash Operations deposits and withdrawals) with the same flows invested in VWCE.DE. Benchmark closes come from the already-published `data/candles/VWCE.DE/d1.json`, and the ATR exit reads the already-published `data/scan-bars.json`; both are fetched with the existing automatic screener check, widening that named offline-first exception by two existing files rather than adding a new export.
