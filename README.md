# RoboRun Diff · 机器人轨迹与视频对照

两次实验都把圆环放到了目标位置。第二次，右夹爪多绕了一段。这段弯路发生在交接前，还是交接后？

把两条录制停在同一个动作，就能沿时间轴查到答案。有轨迹可以量出末端相距多少毫米，只有录像也可以看出哪一块画面变了。适合复核遥操作示范、模仿学习数据和手术机器人台架实验。文件在自己的浏览器里处理，无需注册或安装软件。

[**▶ 打开工作台**](https://wu-make.github.io/episode-diff/)　 [**📂 导入 LeRobot v3**](https://wu-make.github.io/episode-diff/?import=lerobot)　 [使用指南](https://wu-make.github.io/episode-diff/guide/)

Robot trajectory comparison and video frame comparison for imitation learning and teleoperation. [Read in English →](README.en.md)

[![两次圆环交接的同步画面及像素差异图。交接后 1.97 秒，亮部集中在右夹爪和圆环。](docs/media/handoff-still.png)](docs/media/handoff.gif)

A、B 是两条仿真录制。右图是工作台在同一对齐时刻算出的像素差异，越亮表示颜色变化越大。[回放交接前后（约 4 秒 GIF）](docs/media/handoff.gif) · [自己拖动视频时间轴](https://wu-make.github.io/episode-diff/?view=video)

## 从一组有答案的实验开始

| 实验 | 打开后看哪里 |
| --- | --- |
| 仿真圆环交接 · 轨迹和视频 | A 在 5.50 秒交接，B 在 6.25 秒交接。将交接设为零点，右侧末端首次达到 10 mm 阈值的采样时刻是 **+0.708 秒**。点击「最大偏差」，两段回放会停在 **+1.958 秒**，此时相距 **65.08 mm**。[复查交接](https://wu-make.github.io/episode-diff/) · [录制来源](public/examples/provenance.txt) |
| ROSMA 穿线练习 · 真机轨迹 | da Vinci Research Kit（dVRK）的第 04、05 次练习，按各自录制起点对齐。左侧器械在 **14.078 秒**相距 **93.19 mm**。15.778 秒重合时段内的时间加权均值为 **61.11 mm**。这个距离同时反映起始位姿、路径和动作节奏。[看真机轨迹](https://wu-make.github.io/episode-diff/?example=rosma) · [看导出的报告](https://wu-make.github.io/episode-diff/examples/rosma/report.html) |
| PushT · LeRobot v3 | 选择这个版本的 episode **1** 和 **2**，按录制起点比较 `observation.state` 的第一个分量。118 个配对时刻的时间加权平均绝对差是 **97.79**，单位沿用数据集。切到 `observation.image`，可以看两次推块的画面。[下载本例数据](https://huggingface.co/datasets/lerobot/pusht/tree/7628202a2180972f291ba1bc6723834921e72c19) |

<details>
<summary>查看完整工作台</summary>

![工作台并排显示两条录制，下方有回放时间轴、对齐设置和可点击的末端距离曲线。](public/preview.jpg)

</details>

## 把自己的两条录制放进来

单独的文件从「导入录制」打开。给 A 选好文件，可填实验名称，点「使用这段录制」，然后同样设置 B。LeRobot 目录可以一次选好两条。

| 手里有什么 | 怎么比较 |
| --- | --- |
| **LeRobot v3 本地数据集** | 选择含 `meta/info.json` 的根目录，再选同一任务的两条 episode。可选一个数值字段、一台共同相机，或者两者都选。工作台从 Parquet 索引取对应行和每台相机的时间窗口，两条录制共用一个 MP4 也可以直接打开。 |
| **CSV / TSV 轨迹** | 为 A、B 各拖入一份 UTF-8 表格。可比较单臂或双臂的 XYZ 和夹爪开度。列名不同，就在「CSV 列与单位」里指定时间、坐标、开度和可选动作列。支持秒、毫秒和米、毫米。 |
| **MIRA v1 / v2 录制** | 选 ZIP、解压目录或轨迹 JSONL。可按抓取、释放等事件对齐，比较左右末端、夹爪，以及每臂最多 7 个已记录的关节角。 |
| **只有两段录像** | A、B 各选一个视频，再找一个共同动作。支持本机浏览器能解码的 MP4、WebM、M4V 和 MOV。 |
| **同步轨迹和视频** | 将同次实验的轨迹和视频一起放入 A，另一组放入 B。也可稍后补视频。第一条轨迹记录应对应视频起点，数值和画面各按自己的重合时段分析。 |

对于 Hugging Face 的 LeRobotDataset v3.0 格式，`observation.state`、`action` 等标量或一维数值字段逐分量比较，保留数据集的原单位。相机支持元数据标为 `video` 的外部视频。使用内嵌在 Parquet 的 `image` 列时，可以先把它导出成视频，再走双视频入口。[LeRobot 文件布局与支持范围](https://wu-make.github.io/episode-diff/guide/#lerobot)

<details>
<summary>下载上面用的 PushT 数据集（约 7.7 MB）</summary>

装有 Hugging Face CLI 时，运行下面的命令。完成后在「导入录制 → LeRobot v3」选择新建的 `pusht` 目录。

```sh
hf download lerobot/pusht --repo-type dataset --revision 7628202a2180972f291ba1bc6723834921e72c19 --local-dir pusht
```

</details>

<details>
<summary>看一份最小 CSV，或下载两套成对的练习文件</summary>

时间严格递增。下面是一条单臂轨迹，坐标以米计，在动作发生的那一行写入可选的 `event`。

```csv
t_s,right_x_m,right_y_m,right_z_m,event
0.00,0.100,0.200,0.300,
0.05,0.102,0.198,0.300,grasp
0.10,0.105,0.198,0.301,
```

[A 轨迹](https://wu-make.github.io/episode-diff/examples/a.csv) · [A 视频](https://wu-make.github.io/episode-diff/examples/a.mp4)　 [B 轨迹](https://wu-make.github.io/episode-diff/examples/b.csv) · [B 视频](https://wu-make.github.io/episode-diff/examples/b.mp4)

</details>

## 对齐、回放和找出差异

1. **选零点。**「对齐锚点」就是两边都认作零秒的那一刻。可选录制起点、同名事件，或分别拖动 A、B 找到同一个动作。同名动作出现多次时可按出现顺序选。时间轴上的负数表示动作之前。
2. **选要量的东西。**「比较通道」是本次要检查的一项数据，例如右侧末端、夹爪开度、某个关节或视频画面。按通道单位填写阈值，点「运行分析」。点曲线、最大偏差或「首次达到阈值」，两段录制会一起跳转。
3. **看它怎么走到这里。** 比较末端时可展开「末端轨迹叠加」，在 XY、XZ、YZ 三个平面间切换，点路径定位到对应时刻。只有轨迹时会自动展开。时间轴可回到零点，空格播放或暂停，左右方向键逐采样点移动。支持 0.25×、0.5×、1× 和 2× 回放。

设置旁的「说明书」可以原地查看。更改通道、锚点或阈值后，重新运行分析即可导出新结果。视频取样也可以中途取消，调低频率再跑。首次打开交接示例会先显示轨迹结果和峰值处的两张静帧，播放或查看另一帧时才加载视频。

### 这些数值怎么算

- **轨迹。** 在两段录制的重合时段，取双方采样时刻的并集，补入对齐零点和两端，做线性插值。同一坐标系中的末端用三维欧氏距离（mm），0–1 的夹爪开度用绝对差（百分点）。MIRA 关节用原始展开角度的绝对差（°），比较前需确认两次使用相同的角度约定。
- **断点。** 空值、MIRA 跳帧或场景切换，以及超过中位采样间隔三倍的空档会断开曲线。平均偏差按有效时长做梯形积分。峰值、首次达到阈值都是实际比较过的采样时刻。
- **视频。** 先将较宽画面居中裁到共同宽高比，再缩放到同一网格，长边最多 256 像素，透明区域按黑底合成。对每个像素的 8 位 sRGB 三通道求平均绝对差（RGB MAE），除以 255 后写成百分比。满幅黑对白是 100%，黑对纯红是 33.33%。可选每秒 1、4 或 12 对，保留零点和两端，最多 241 对，均值按时间加权。短于取样间隔的动作可能漏掉，光照、机位和压缩也会影响分数。[看实际视频报告中的峰值帧和差异图](public/frame-comparison.png)

## 把结果带回实验记录

| 导出 | 可以带走什么 |
| --- | --- |
| **Word（.docx）** | 可编辑的报告，含对齐设置、指标、曲线和自己的备注。末端轨迹叠加打开时会附上所选投影。视频报告附峰值时刻的 A、B 原帧和差异图。 |
| **独立 HTML** | 同样的图文嵌在一个文件里，可离线打开，发给同事，也可从浏览器打印成 PDF。[打开报告样本](https://wu-make.github.io/episode-diff/examples/rosma/report.html) |
| **逐点 CSV** | 每行保留对齐时间、两边各自的时间、差值和阈值。轨迹有有效性与连续性标记，`threshold_mm` 等列名标明单位。视频有采样尺寸和目标频率。LeRobot 另带任务、episode 编号与字段或相机来源，视频还保留共享 MP4 中的实际取帧时间。 |

要把结果归到某个实验目录，在「导出报告 → 保存位置」选择文件夹。当前标签页会记住它，重复导出自动加 `(2)`、`(3)`。只提供「浏览器下载」时，可开启浏览器的「每次询问保存位置」，或将导出后的文件链接另存。刷新会清空当前录制，需要保留的结果请先导出。

## 复算与本地运行

ROSMA 示例附有两份原始来源的轨迹摘录和独立 Python 脚本。用 Python 3.8+ 标准库即可离线复算 1,579 个配对时刻。若已导出这组对照的 CSV，将第二行的文件名换成自己的路径，便可逐行核对时钟、距离和连续标记。[数据出处与复算说明](public/examples/rosma/)

```sh
python public/examples/rosma/reproduce.py
python public/examples/rosma/reproduce.py --export rosma.csv
```

本地开发需要 Node.js 22.12+。网站也可以作为静态文件部署。

```sh
git clone https://github.com/wu-make/episode-diff.git
cd episode-diff
npm ci
npm run dev
```

`npm test` 检查解析、单位、插值、缺失区间和 RGB 计算。`npm run build` 生成 `dist/`。构建后运行 `npx playwright install chromium` 和 `npm run test:browser`，会用已知像素值的短片及实际导出的文件检查结果。[![主分支测试与发布状态](https://github.com/wu-make/episode-diff/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/wu-make/episode-diff/actions/workflows/pages.yml)

独立录制每段上限为 200,000 个采样点、64 MiB 轨迹和 512 MiB 视频。LeRobot 按所选 episode 和字段读取，每条上限为 200,000 行、400 万个数值。部署无需后端或 API 密钥。视频能否解码取决于浏览器和操作系统。

## 引用与反馈

软件采用 MIT 许可。GitHub 首页的 **Cite this repository** 提供软件引用。使用两份 ROSMA 轨迹时请另行引用数据作者，轨迹沿用 CC BY 4.0。[软件引用](CITATION.cff) · [ROSMA 数据集](https://doi.org/10.5281/zenodo.7100542) · [MIT 许可](LICENSE)

如果它帮你找到了某次示范里的一处偏差，欢迎点个 **Star**。遇到读不进来的录制，贴一行表头、几行方便公开的数据和预期结果，就能帮我们复现。项目原名 Episode Diff，原地址沿用至今。[提交 Issue](https://github.com/wu-make/episode-diff/issues)
