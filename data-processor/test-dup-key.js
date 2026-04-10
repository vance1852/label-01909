const { MatchService } = require('./electron/services/matchService');

console.log('=== 同步匹配服务 - 重复主键测试 ===\n');
for (let run = 0; run < 10; run++) {
  const result = MatchService.matchData({
    sourceData: [
      { id: 'A', val: 'first' },
      { id: 'A', val: 'second' },
      { id: 'A', val: 'third' },
    ],
    targetData: [{ id: 'A' }],
    sourceKeyColumn: 'id',
    targetKeyColumn: 'id',
    columnsToMatch: ['val'],
    matchMode: 'exact',
  });
  console.log(`Run ${run + 1}: val = '${result.data[0].val}'`);
}

console.log('\n=== 测试：模糊匹配也会有同样问题吗？ ===\n');
for (let run = 0; run < 5; run++) {
  const result = MatchService.matchData({
    sourceData: [
      { name: 'Apple', score: 10 },
      { name: 'Apple', score: 20 },
      { name: 'Apple', score: 30 },
    ],
    targetData: [{ student_name: 'Apple Inc' }],
    sourceKeyColumn: 'name',
    targetKeyColumn: 'student_name',
    columnsToMatch: ['score'],
    matchMode: 'fuzzy',
    fuzzyThreshold: 0.3,
  });
  console.log(`Fuzzy Run ${run + 1}: score = '${result.data[0].score}'`);
}

console.log('\n=== Map迭代顺序测试 ===\n');
const map = new Map();
map.set('a', 1);
map.set('b', 2);
map.set('a', 3); // 覆盖 'a'

console.log('Map entries after overwriting:');
for (const [k, v] of map) {
  console.log(`  ${k}: ${v}`);
}
console.log('注意：Map 是按插入顺序迭代，但重复key会被覆盖！');

console.log('\n=== 结论：单纯的同步测试是确定的，因为Map在单线程中按顺序覆盖 ===');
console.log('但：如果文件读取是异步的或者源数据有不同顺序，或者有Worker线程问题？');
console.log('\n让我再测试：打乱sourceData顺序的影响...');

const orders = [
  [
    { id: 'A', val: 'first' },
    { id: 'A', val: 'second' },
    { id: 'A', val: 'third' },
  ],
  [
    { id: 'A', val: 'third' },  // 顺序反过来
    { id: 'A', val: 'second' },
    { id: 'A', val: 'first' },
  ],
];

orders.forEach((data, idx) => {
  const result = MatchService.matchData({
    sourceData: data,
    targetData: [{ id: 'A' }],
    sourceKeyColumn: 'id',
    targetKeyColumn: 'id',
    columnsToMatch: ['val'],
    matchMode: 'exact',
  });
  console.log(`Order ${idx}: val = '${result.data[0].val}'`);
});

console.log('\n!!! 发现问题根源：源数据顺序决定结果，但用户期望的是一个"确定"的行为，');
console.log('而不是由数据顺序隐式决定的"最后一条"。问题是：');
console.log('1. 用户无法控制取哪一条（应该提供策略选择）');
console.log('2. 模糊匹配时的Map迭代，虽然ES6规范是确定的，但相似度比较逻辑有问题 ===');

console.log('\n=== 检查模糊匹配的真正问题：当有多个相同最高相似度时... ===\n');
for (let run = 0; run < 3; run++) {
  const result = MatchService.matchData({
    sourceData: [
      { key: 'APPLE', val: 'first' },   // 相似度：0.5
      { key: 'apple', val: 'second' },  // 完全匹配 - 相似度1！
      { key: 'Apple', val: 'third' },   // 完全匹配 - 相似度1！
    ],
    targetData: [{ key: 'apple' }],
    sourceKeyColumn: 'key',
    targetKeyColumn: 'key',
    columnsToMatch: ['val'],
    matchMode: 'fuzzy',
    fuzzyThreshold: 0.5,
  });
  console.log(`相同最高相似度测试 Run ${run + 1}: val = '${result.data[0].val}'`);
}
