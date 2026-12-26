# 出典と適用範囲

## 布の測定値

12種の布は、すべて下の2論文の表から写しました。表にない値は「なし」とし、推測で埋めたものはありません。呼び名（夏スーツ地、チノなど）と画面の色は、組成・組織・目付からこのラボで付けた見立てです。

| | 呼び名 | 組成・組織 | 目付 g/m² | E100 % | 曲げ FAST µN·m | 曲げ KES µN·m | せん断 N/m | ドレープ係数 | 山 |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| F1 | ブラウス・裏地 | ポリエステル100% 3/1綾 | 135.2 | 1.1 / 3.9 | 4.5 / 1.9 | 1.95 / 0.61 | 23 | 0.222 | なし |
| F2 | 薄手ブラウス | ポリエステル100% 平 | 83.7 | 1.6 / 18.0 | 2.1 / 1.1 | 0.85 / 0.33 | 16 | 0.227 | なし |
| F3 | ストレッチ服地 | ポリエステル・レーヨン混 ストレッチ2/1綾 | 286.1 | 11.9 / 11.7 | 7.7 / 6.3 | 2.97 / 2.40 | 27 | 0.285 | なし |
| F4 | 夏スーツ地 | ウール100% 平 | 161.8 | 1.4 / 4.9 | 7.6 / 3.9 | 3.24 / 1.61 | 33 | 0.319 | なし |
| F5 | スーツ地 | ウール75%混 ストレッチ2/1綾 | 178.7 | 4.9 / 5.9 | 5.7 / 5.3 | 2.14 / 2.00 | 24 | 0.348 | なし |
| F6 | 中厚の服地 | ポリエステル100% 平 | 159.8 | 6.5 / 5.1 | 9.1 / 9.3 | 3.62 / — | 24 | 0.403 | なし |
| F7 | 張りのある服地 | ポリエステル97% ストレッチ平 | 178.1 | 3.2 / 3.4 | 11.9 / 9.8 | 5.32 / — | 38 | 0.442 | なし |
| F8 | チノ・厚手綿 | 綿65%混 2/1綾 | 253.4 | 1.6 / 10.6 | 32.1 / 10.3 | 7.43 / 3.70 | 60 | 0.548 | なし |
| F9 | コート地 | ポリエステル・レーヨン 厚地平 | 366.8 | 1.5 / 2.8 | 94.3 / 23.4 | 33.54 / 9.89 | 67 | 0.647 | なし |
| FB1 | スーツ地（綾） | ウール100% 綾 | 175.0 | 2.0 / 13.5 | 5.0 / 3.7 | なし | 30 | 0.244 | 7 |
| FB2 | 硬い厚地デニム級 | 綿100% 厚地綾 | 506.0 | 0.7 / 0.6 | 862.6 / 621.3 | なし | 1054 | 0.918 | 9 |
| FB3 | サテン | ポリエステル100% 朱子 | 76.0 | 2.5 / 6.7 | 2.0 / 1.4 | なし | 20 | 0.304 | 8 |

「/」はたて / よこ。E100 は 98.1 N/m（100 gf/cm）で引いたときの伸び。

- **F1–F9** S. Petrak, M. Mahnić Naglić, D. Rogale, J. Geršak (2021). [Analysis of Polygonal Computer Model Parameters and Influence on Fabric Drape Simulation](https://doi.org/10.3390/ma14216259). *Materials* 14(21), 6259。KES-F と FAST の両方で測った材料定数と、Cusick ドレープ係数（円盤18 cm、試料30 cm）。
- **FB1–FB3** A. Rudolf, M. Zadravec, Z. Stjepanović (2016). [Investigations Regarding the Effects of Simulating Parameters During 3D Garments' Drape Simulations](https://doi.org/10.5604/12303666.1221749). *Fibres & Textiles in Eastern Europe* 24, 6(120), 143–150。FAST の材料定数、ドレープ係数、山の数。円盤と試料の寸法は同じ。

KES の単位は、曲げ 1 cN·cm = 10⁻⁴ N·m、せん断 1 cN/(cm·°) = 57.3 N/m（1 rad あたり）で換算しました。F6 と F7 の KES よこ方向の曲げは、論文の表では 0.3980 と 0.4440 です。同じ布の FAST の値の約40倍になり、小数点の誤記とみられるため使っていません。代わりに、KES のたて方向に FAST のよこ/たて比を掛けました。

## 歩行と走行

骨格の動きは [gait-motion-lab](https://github.com/na-bey/gait-motion-lab)（na-bey、MITライセンス、コミット `01183a1`）の F01 を既定の設定で生成したものです。127点のうち体の形に要る33点を取り出し、12次までの周期フーリエ係数にしました（[extract_gait.py](data/extract_gait.py)）。元の骨格との差は、歩行で最大3.6 mm、走行で最大3.3 mmです。元と同じく架空の体格で、計測した個人の歩行ではありません。著作権表示とライセンス文は [data/LICENSE-gait-motion-lab](data/LICENSE-gait-motion-lab) にあります。計算と表示のコードは新しく書いたもので、同リポジトリからは写していません。教材の組み立て方は参考にしました。

## 式と考え方

「本文未読」は、書誌と要旨だけを確かめ、本文を読んでいない資料です。式はよく知られた形を使い、このラボの中で独立に検算しました。

| 使った所 | 資料 |
|---|---|
| 曲げ長さと片持ち試験 | F. T. Peirce (1930). [The "Handle" of Cloth as a Measurable Quantity](https://doi.org/10.1080/19447023008661529). *J. Textile Inst.* 21（本文未読） |
| ドレープ係数の測り方、曲げとせん断の影響 | G. E. Cusick (1965). [The Dependence of Fabric Drape on Bending and Shear Stiffness](https://doi.org/10.1080/19447026508662319)、(1968). [The Measurement of Fabric Drape](https://doi.org/10.1080/00405006808659985)。*J. Textile Inst.*（ともに本文未読） |
| ひだが複数の状態で安定すること | E. Cerda, L. Mahadevan, J. M. Pasini (2004). [The elements of draping](https://doi.org/10.1073/pnas.0307160101). *PNAS* 101, 1806–1810 |
| 引張しわの波長 | E. Cerda, L. Mahadevan (2003). [Geometry and Physics of Wrinkling](https://doi.org/10.1103/PhysRevLett.90.074302). *Phys. Rev. Lett.* 90, 074302（本文未読） |
| 布目に沿った伸び・せん断の条件と陰解法 | D. Baraff, A. Witkin (1998). [Large steps in cloth simulation](https://doi.org/10.1145/280814.280821). *SIGGRAPH '98*（本文未読） |
| 2次の後退差分を布に使うこと | K.-J. Choi, H.-S. Ko (2002). [Stable but responsive cloth](https://doi.org/10.1145/566570.566624). *SIGGRAPH 2002*（本文未読） |
| 隣の三角形から曲率を求める要素 | E. Oñate, F. Zárate (2000). [Rotation-free triangular plate and shell elements](https://doi.org/10.1002/%28SICI%291097-0207%2820000110/30%2947:1/3%3C557::AID-NME784%3E3.0.CO;2-9). *Int. J. Numer. Meth. Engng.* 47, 557–602（本文未読） |
| 位置について2次式の曲げエネルギー | M. Bergou ほか (2006). [Discrete quadratic curvature energies](https://doi.org/10.1145/1185657.1185663)（本文未読） |
| 皮膚と布の摩擦係数の範囲 | L.-C. Gerhardt ほか (2009). [Skin–textile friction and skin elasticity in young and aged persons](https://doi.org/10.1111/j.1600-0846.2009.00363.x)。平均0.30〜0.43（要旨の値、本文未読） |

## 出典のない値

次は測定値ではなく、このラボで置いた仮定です。結論がこれらに左右される所は [MECHANICS.md](MECHANICS.md) に書きました。

- 低荷重での引張剛性 600 N/m
- せん断と曲げの内部摩擦の代わりに使う粘性（0.02秒、しわの実験では0.03秒）
- 面に垂直な抗力係数 1.2、接線方向 0.02、一緒に動く空気の厚み 6 cm
- 布どうしの摩擦係数 0.3
- 体の肉付き（ウエスト約66 cm、腰まわり約91 cm）
