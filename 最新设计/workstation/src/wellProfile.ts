// 丰深1《井身结构数据.xls》表 1 第 9、13、17、21 行。
// 三开井眼 241.30 mm 来自《分段钻具组合.xls》表 1 第 17 行。
export const fengshenProfile = {
  wellId: '丰深1',
  openHoleMm: 241.3,
  casings: [
    { name: '导管', top: 16.3, shoe: 45, outside: 508, installedAfterDepth: 45 },
    { name: '表层套管', top: 0, shoe: 499.15, outside: 365.13, installedAfterDepth: 500 },
    { name: '技术套管', top: 0, shoe: 3691.37, outside: 282.58, installedAfterDepth: 3693 },
    { name: '油层悬挂套管', top: 3488, shoe: 7125, outside: 196.85, installedAfterDepth: 7125 },
  ],
};
