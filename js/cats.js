/* 2匹の性格と、ポーズごとの画像。性格の値は 0〜1(speed と patience を除く)。 */
(function (root) {
  'use strict';
  const CATS = {
    latte: {
      name: 'ラテ', sex: '♂', note: '寂しがりの甘えん坊。俊敏だけど臆病。モカには強い。',
      traits: {
        active: 0.8,    // よく動く
        speed: 1.7,     // 俊敏
        cuddly: 1,      // 甘えん坊
        lonely: 1,      // 寂しがり
        timid: 0.95,    // 怖がり
        dominant: 0.8,  // 相手の猫への強さ
        foodie: 0.2,    // 食べ物への執着
        moody: 0.1,     // 気分のむら
        patience: 16,   // なでられて平気な秒数
        box: 0.7,       // 自分から箱に入る頻度
        gourmet: 0,     // 1 = おいしいものしか食べたがらない
        scratch: 1,     // 1 = いやなことがあると爪とぎをする
      },
      voice: 620,
      // 写真を変形させるポーズ。h = 画面の高さに対する表示の高さ、w = 縦横比、right = 写真が右向き
      // head = 頭の中心と半径、neck = 首の軸、ears = 耳の先、chest = 呼吸の中心、wag = 揺らす部分(中心と半径)
      // stool = 絵のスツールに乗る、bed = 写真のスツールごと写っている(上の部分だけ動かす)、foot = 足元の浮き
      poses: {
        sit: { img: 'latte-sit', h: 0.37, w: 900 / 878, closed: true, foot: 0.04, head: [0.17, 0.17, 0.2, 0.18], neck: [0.32, 0.36], ears: [[0.02, 0.05], [0.33, 0.06]], chest: [0.6, 0.55] },
        loaf: { img: 'latte-loaf', h: 0.31, w: 900 / 611, closed: true, head: [0.48, 0.18, 0.17, 0.22], neck: [0.48, 0.38], ears: [[0.35, 0.03], [0.64, 0.05]], chest: [0.7, 0.6], wag: [[0.04, 0.68, 0.14]] },
        belly: { img: 'latte-belly', h: 0.35, w: 900 / 593, head: [0.18, 0.3, 0.1, 0.17], neck: [0.17, 0.48], ears: [], chest: [0.4, 0.68], wag: [[0.03, 0.34, 0.12], [0.6, 0.1, 0.26], [0.79, 0.28, 0.2], [0.97, 0.95, 0.12]] },
        sleep: { img: 'latte-curl', h: 0.28, w: 900 / 630, closed: true, rot: 14, head: [0.1, 0.45, 0.16, 0.25], neck: [0.25, 0.5], ears: [], chest: [0.6, 0.65], wag: [[0.78, 0.08, 0.16]] },
        beg: { img: 'latte-beg', h: 0.4, w: 673 / 900, closed: true, head: [0.42, 0.38, 0.45, 0.3], neck: [0.48, 0.72], ears: [[0.07, 0.3], [0.68, 0.2]], chest: [0.5, 0.75], wag: [[0.77, 0.04, 0.14]] },
      },
      // 歩く体。長さの単位は胴の画像の画素。belly = 床からお腹までの高さ
      // gait = 歩き方のくせ。stride 歩幅、lift 足を上げる高さ、bob 上下動、sway 肩と腰の揺れ、plod 足を床につけている長さ
      rig: { scale: 0.0004, head: 0.9, headAt: [-375, -545], ear: [145, -128], belly: 205, bottom: 425, frontX: -265, hindX: 285, tail: 430, jiggle: 0.4,
        gait: { stride: 1.12, lift: 1.1, bob: 0.8, sway: 0.7, plod: 0 } },
    },
    mocha: {
      name: 'モカ', sex: '♀', note: '気分屋のぽっちゃりさん。あまり動かないけど、おいしいものは別。',
      traits: {
        active: 0.15, speed: 0.7, cuddly: 0.55, lonely: 0.15, timid: 0.1,
        dominant: 0.2, foodie: 1, moody: 1, patience: 9, box: 0.6, gourmet: 1, scratch: 0,
      },
      voice: 430,
      poses: {
        sit: { img: 'mocha-sit', h: 0.41, w: 484 / 900 * 1.06, closed: true, head: [0.46, 0.15, 0.46, 0.17], neck: [0.47, 0.31], ears: [[0.2, 0.03], [0.7, 0.02]], chest: [0.5, 0.6], wag: [[0.95, 0.73, 0.13]] },
        yawn: { img: 'mocha-yawn', h: 0.41, w: 484 / 900 * 1.06, head: [0.46, 0.17, 0.46, 0.17], neck: [0.47, 0.31], ears: [], chest: [0.5, 0.6], wag: [[0.95, 0.73, 0.13]] },
        loaf: { img: 'mocha-loaf', h: 0.33, w: 900 / 608, closed: true, head: [0.57, 0.16, 0.16, 0.2], neck: [0.57, 0.36], ears: [[0.45, 0.02], [0.68, 0.03]], chest: [0.76, 0.6], wag: [[0.24, 0.62, 0.16]] },
        perch: { img: 'mocha-perch', h: 0.36, w: 810 / 900, closed: true, right: true, stool: true, head: [0.72, 0.24, 0.3, 0.26], neck: [0.62, 0.45], ears: [[0.52, 0.15], [0.88, 0.12]], chest: [0.28, 0.4], wag: [[0.46, 0.95, 0.3]] },
        belly: { img: 'mocha-belly', h: 0.36, w: 900 / 693, closed: true, head: [0.12, 0.62, 0.17, 0.24], neck: [0.27, 0.65], ears: [], chest: [0.55, 0.7], wag: [[0.56, 0.1, 0.2], [0.72, 0.04, 0.2], [0.93, 0.06, 0.2]] },
        sleep: { img: 'mocha-sleep', h: 0.37, w: 900 / 592, right: true, bed: true, head: [0.77, 0.17, 0.09, 0.12], neck: [0.68, 0.2], ears: [[0.73, 0.04]], chest: [0.42, 0.16], wag: [[0.02, 0.24, 0.08]] },
        grumpy: { img: 'mocha-grumpy', h: 0.34, w: 900 / 782, head: [0.55, 0.17, 0.24, 0.2], neck: [0.6, 0.38], ears: [[0.41, 0.04], [0.72, 0.07]], chest: [0.7, 0.7], wag: [[0.03, 0.72, 0.1]] },
        beg: { img: 'mocha-beg', h: 0.37, w: 900 / 785, closed: true, head: [0.44, 0.33, 0.33, 0.31], neck: [0.42, 0.68], ears: [[0.27, 0.03], [0.76, 0.17]], chest: [0.4, 0.72], wag: [[0.95, 0.08, 0.16]] },
      },
      rig: { scale: 0.0004, head: 0.92, headAt: [-375, -600], ear: [150, -120], belly: 165, bottom: 495, frontX: -255, hindX: 270, tail: 400, jiggle: 1,
        gait: { stride: 0.82, lift: 0.7, bob: 1.5, sway: 2, plod: 0.04 } },
    },
  };
  const TRAITS = { latte: CATS.latte.traits, mocha: CATS.mocha.traits };
  if (typeof module !== 'undefined' && module.exports) module.exports = { CATS, TRAITS };
  else Object.assign(root, { CATS, TRAITS });
})(typeof window !== 'undefined' ? window : globalThis);
