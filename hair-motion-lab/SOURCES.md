# 由来と適用範囲

計算、画面、テスト、解説は、この教材のために新しく書いたものです。外部のコードや計測データは含みません。例外は、下に記す歩行・走行の頭の軌道だけです。

## 歩行・走行の頭の軌道

[Gait Motion Lab](https://github.com/na-bey/gait-motion-lab)（コミット `01183a1`）で成人女性の例 F01 を生成し、頭の付け根、頭の傾き、胸の位置と向きを6次までのフーリエ級数に変換しました。`index.html` の `GAIT` がその係数です。教材の構成（解説、由来、検算、テストを1組にする形）も同作品を参考にしました。同作品は次のライセンスで公開されています。

> MIT License
>
> Copyright (c) 2026 Gait Motion contributors
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## 参照した資料と使った所

「要約」は、論文の要旨や紹介ページ、または本文の自動要約から値を取ったものです。引用や再利用の前に、原文で確かめてください。

| 資料 | 使った所 | 読んだ範囲 |
|---|---|---|
| Goldstein, Warren, Ball (2012) [Shape of a Ponytail and the Statistical Physics of Hair Fiber Bundles](https://doi.org/10.1103/PhysRevLett.108.078101)、[公開原稿](https://arxiv.org/abs/1204.0371) | 直径79 ± 16 µm、密度、ヤング率、ℓ ≈ 5 cm、約9,500本のポニーテール | 本文の要約 |
| Keller (2010) [Ponytail Motion](https://doi.org/10.1137/090760477) | 上下動が横ゆれを育てる仕組み、吊り鎖としてのゆれ方 | 本文の要約 |
| Schulze zur Wiesche, Focht, Wortmann (2015) [Natural swing frequency of human hair](https://research.manchester.ac.uk/en/publications/natural-swing-frequency-of-human-hair-a-novel-method-to-quantify-/)、IFSCC チューリッヒ大会 | 18 cmの毛束の 1.46 Hz、対数減衰率の図の軸の範囲 | 発表資料の紹介ページの要約 |
| Bechthold, Schulze zur Wiesche, Wortmann (2018) [Morphological Changes of Human Hair Related to "Graying"](https://library.scconline.org/v069n05/34)、J. Cosmet. Sci. 69, 335–346 | 毛束の寸法（18 cm・4 g）、駆動1.40 Hz・60°、対数減衰率の定義 | 該当ページの要約 |
| Galliano, Lheur, Santoprete (2015) [Analysing the movement of a hair swatch using video and image analysis](https://doi.org/10.1111/ics.12168) | 27 cm・2.7 gの毛束のI字とS字、1.5 Hzで最大、止まるまで約8〜4秒 | 本文の要約 |
| Miller, Lazarus, Audoly, Reis (2014) [Shapes of a Suspended Curly Hair](https://doi.org/10.1103/PhysRevLett.112.068103) | 平らなくせとらせんの境目 | 本文の要約 |
| Bico, Roman, Moulin, Boudaoud (2004) [Elastocapillary coalescence in wet hair](https://doi.org/10.1038/432690a) | 濡れた毛が束になる理由 | 本文の要約 |
| [The Matrix Revisited](https://library.scconline.org/v072nSE/48)、J. Cosmet. Sci. 72 特別号 (2021)、673 | 乾いた毛のヤング率は濡れた毛の2〜3倍 | 該当ページの要約 |
| [J. Soc. Cosmet. Chem. 3(2)](https://library.scconline.org/v003n02/31) | 水を吸った毛の重さが約31%増える | 該当ページの抜粋 |
| MacDougall, Moore (2005) [Marching to the beat of the same drummer](https://doi.org/10.1152/japplphysiol.00138.2005) | 歩調の平均 2.0 Hz、頭の上下20 mm・左右10 mm（振幅） | 本文の要約 |
| Anastasopoulos ほか (2015) [Fast gaze reorientations by combined movements of the eye, head, trunk and lower extremities](https://doi.org/10.1007/s00221-015-4238-4) | 90°の振り向きで頭の最大の速さ 279 ± 80°/秒 | 本文の要約 |

円柱の抵抗係数 1 + 10 Re^(−2/3) は、F. M. White の流体力学の教科書で知られる近似式です。原典のページは照合していません。遅い流れでは Lamb の理論式と2割以内で合うことをテストで確かめています。毛束に沿う向きの抵抗を粘性の項の半分とするのは、この教材の仮定です。

毛束の曲げ・張力・減衰の解き方は、[Discrete Elastic Rods](https://doi.org/10.1145/1360612.1360662)（Bergou ほか 2008）や [Super-Helices](https://doi.org/10.1145/1141911.1142012)（Bertails ほか 2006）のような弾性棒の計算と同じ種類の問題を、ねじれを省いて簡単にしたものです。両論文の実装や式を移したものではなく、本文も読んでいません。

## 設計値

次の値は見た目と動きのために決めたもので、統計や計測ではありません。

- 髪型ごとの本数、太さ、先細り、生え際の位置、くせの強さ、縦ロールの伸び
- 頭・首・肩の形と、毛束との摩擦係数
- 振り向く、かしげる、うなずく、急に止まる、跳ぶ、突風の大きさと時間の変化
- 後れ毛の減衰比0.03、縦ロールの減衰比0.18
