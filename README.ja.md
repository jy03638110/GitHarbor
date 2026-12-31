<p align="center">
  <img src="docs/screenshots/banner-en.png" alt="GitHarbor — a fast, reliable desktop workbench for GitHub" width="100%" />
</p>

<h1 align="center">GitHarbor</h1>

<p align="center">
  <strong>GitHub を安定・快適に閲覧するための Windows デスクトップワークベンチ</strong><br/>
  リポジトリ検索 · ソースプレビュー · Issues / Releases 閲覧 · アプリ内リリースダウンロード · 複数ルートの自動フェイルオーバー
</p>

<p align="center">
  <a href="README.md">简体中文</a> ·
  <a href="README.en.md">English</a> ·
  <a href="README.ja.md">日本語</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011%20x64-2f6fb5?style=flat-square" alt="Platform" />
  <img src="https://img.shields.io/badge/Electron-37-1d2c39?style=flat-square&logo=electron&logoColor=white" alt="Electron" />
  <img src="https://img.shields.io/badge/React-18-149eca?style=flat-square&logo=react&logoColor=white" alt="React" />
  <img src="https://img.shields.io/badge/license-Apache%202.0-2e8b62?style=flat-square" alt="License" />
  <img src="https://img.shields.io/badge/UI-English%20%7C%20%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-e89b3c?style=flat-square" alt="UI languages" />
</p>

> GitHarbor は、アカウント登録もテレメトリも不要な、完全オープンソースの GitHub デスクトップクライアント（Windows 向け）です。リポジトリ、ソースファイル、Issues、Pull Requests、Releases へのアクセスはすべてメインプロセスが一元管理し、複数のルートから健全なものを自動選択。失敗時は即座に次のルートへフェイルオーバーするため、GitHub への直接接続が不安定な環境でも快適に閲覧・ダウンロードできます。

> **対応 UI 言語**：English / 简体中文（設定画面で即時切替可能）。この日本語ドキュメントは概要版です。詳細は [English README](README.en.md) または [简体中文 README](README.md) をご覧ください。

## スクリーンショット

> 実際のアプリケーションから取得したスクリーンショットです（デモデータ・匿名化したパスを含みます）。中国語版スクリーンショットは [README.md](README.md) にあります。

| ディスカバー | リポジトリ概要 |
| --- | --- |
| ![Discover](docs/screenshots/en/home.png) | ![Repository overview](docs/screenshots/en/repo-overview.png) |
| **ファイルツリーとソースプレビュー** | **Issues** |
| ![File preview](docs/screenshots/en/files-preview.png) | ![Issues](docs/screenshots/en/issues.png) |
| **Releases とダウンロード可能なアセット** | **ダウンロード管理** |
| ![Releases](docs/screenshots/en/releases.png) | ![Downloads](docs/screenshots/en/downloads.png) |
| **クイックスタートガイド（右上の ?）** | **言語切り替え** |
| ![Quick start](docs/screenshots/en/quick-start.png) | ![Language switch](docs/screenshots/en/language-switch.png) |

## 主な機能

- **ディスカバーと検索**：トレンド / オールタイム人気 / 最近更新の 3 つのフィード。言語・スター数・作成日での絞り込み、並び替え、ページ送りに対応。
- **スマート入力**：アドレスバーに `github.com` のリンクを貼るだけで、リポジトリ、Issue / PR、リリースタグ、ブランチ、ファイルへ直接移動。`owner/repo` の省略形、キーワード検索、アプリ内 URL にも対応。
- **リポジトリ詳細**：スター / ウォッチ / フォーク / オープン Issue などの指標、言語比率、ライセンス、Topics、クローン URL。README は DOMPurify とシンタックスハイライトで安全に描画され、コードブロックはワンクリックでコピー可能。
- **ファイル閲覧とプレビュー**：最大 3,173 ファイルをローカルで即時絞り込みできるファイルツリー（大規模リポジトリはディレクトリ単位の遅延読み込み）。行番号付きハイライト、折り返し、全文コピー、Markdown 描画、画像 / 音声 / 動画プレビュー、バイナリファイルの明示。ブランチとタグの切り替えにも対応。
- **Issues と Pull Requests**：オープン / クローズ / すべての絞り込み、作成日 / 更新日 / コメント数での並び替え。本文、コメントタイムライン、ラベル、担当者、関連参照、@ メンションを表示。
- **Releases**：バージョン一覧と詳細、Markdown のリリースノート、プラットフォーム別アセット絞り込み、**アプリ内ダウンロード**（ストリーミング書き込み、進捗表示、キャンセル、ルート自動切替）。
- **ダウンロード管理**：ファイル名・リポジトリ・パスでの検索、ディスク上の有無での絞り込み、件数 / 存在数 / 使用容量 / 削除済み件数の集計。ファイルを開く、エクスプローラーで表示、パスをコピー、記録のみ削除、ローカルファイル削除、記録の一括クリア、ファイルごと一括削除に対応。サイドバーに件数バッジを表示。
- **UI と多言語**：English / 简体中文 を標準で OS 言語に追従、設定から即時切り替え可能。サイドバーの折りたたみ（`Ctrl + B`）、ウィンドウ幅に追従する可変レイアウト、初回起動時のウェルカムバーと図解付きクイックスタートガイドを搭載。
- **ブックマークと最近開いたリポジトリ**：ローカルに保存されます。
- **ルートと設定**：4 つの内蔵ルート + カスタムプレフィックスミラー、ワンクリック速度テスト、自動 / 手動ルート選択、GitHub トークン（公式 API の上限を 60 回/時から 5,000 回/時に拡大、プライベートリポジトリにも対応）、残量表示。
- **デスクトップ体験**：フレームレスウィンドウ、マウスサイドボタンでの戻る / 進む、`Ctrl + K` で検索フォーカス、データを実行ファイルと同じフォルダに保存するポータブル版。

## 30 秒で使い始める

### 1. ビルドを選ぶ

| ビルド | ファイル名 | こんな人に | 補足 |
| --- | --- | --- | --- |
| **インストーラー**（推奨） | `GitHarbor-Setup-1.0.0.exe` | 1 台の PC で継続利用 | ダブルクリックでインストール。デスクトップ / スタートメニューのショートカットとアンインストーラーを作成 |
| **ポータブル版** | `GitHarbor-1.0.0-Portable.exe` | インストール不要・USB メモリで持ち運びたい | ダブルクリックで起動。データは exe と同じフォルダの `GitHarbor-Data/` に保存 |

最新版は [Releases](../../releases/latest) からダウンロードしてください。動作環境：**Windows 10 / 11（x64）**。Node.js やランタイムのインストールは不要です。

> **初回起動時に Windows SmartScreen で止められた場合**  
> 個人のオープンソースプロジェクトのため、Windows のコード署名証明書を取得していません。画面の **詳細情報 → 実行** をクリックしてください。ブラウザでダウンロード時に警告が出た場合は **保持** を選択してください。

### 2. 3 ステップで開始

1. **「クイックスタート」を開く**：右上の **?** ボタン（または初回起動時のウェルカムバーのボタン）をクリックすると、リンク貼り付け・リポジトリ閲覧・ダウンロード・ショートカットを 1 分で確認できます。
2. **リンクを貼るか検索する**：上部のアドレスバーに `https://github.com/electron/electron` と入力して Enter。クイックスタート内のサンプルリンクをクリックしても OK。`owner/repo` やキーワード検索にも対応。
3. **リリースをダウンロードして管理**：任意のリポジトリの「Releases」タブでアセット右側の「Download」をクリックすると `Downloads/GitHarbor` に保存されます。後からサイドバーの「Downloads」で開く・フォルダを開く・削除ができます。

## スマート入力

アドレスバーは以下の入力形式を認識し、対応する画面を直接開きます。

| 入力 | 開く画面 |
| --- | --- |
| `https://github.com/electron/electron` または `electron/electron` | リポジトリ概要 |
| `https://github.com/electron/electron/issues` | Issues 一覧 |
| `https://github.com/electron/electron/issues/12345`（`/pull/12345` も可） | Issue / PR 詳細 |
| `https://github.com/electron/electron/releases` | Releases 一覧 |
| `https://github.com/electron/electron/releases/tag/v45.8.3` | 特定のリリース |
| `https://github.com/electron/electron/blob/main/package.json` | ソースファイルプレビュー |
| `https://github.com/electron/electron/tree/main/lib` | ディレクトリ閲覧 |
| `rust web framework` | キーワード検索 |
| `githarbor://settings` / `githarbor://downloads` | 設定 / ダウンロード管理 |

`gh-proxy.com/` や `ghproxy.net/` が付いた GitHub リンクも自動的に元の URL として認識されます。

## ショートカット

| 操作 | ショートカット / マウス |
| --- | --- |
| 検索にフォーカス | `Ctrl + K` |
| アドレスバーにフォーカス | `Ctrl + L` |
| サイドバーの折りたたみ / 展開 | `Ctrl + B` |
| 現在のページを再読み込み | `F5` / `Ctrl + R` |
| 戻る / 進む | `Alt + ←` / `Alt + →`、またはマウスサイドボタン |
| フルスクリーン | `F11` |
| ダイアログを閉じる / アドレスバーを離れる | `Esc` |

## プライバシーとセキュリティ

- **アカウント不要・テレメトリなし・広告なし**：利用データを収集せず、解析やクラッシュ送信 SDK も含みません。通信はすべてメインプロセスから GitHub 公式または有効化したミラーへ直接送信されます。
- **トークンはローカルのみ**：GitHub トークンはユーザーデータフォルダの `settings.json` にのみ保存され、アップロードや同期は行われません。送信先は公式 `api.github.com` への直接リクエストのみで、**どのミラーにもトークンは送られません**。
- **公開リポジトリはトークン不要**：匿名のまま閲覧可能（公式 60 回/時）。上限引き上げやプライベートリポジトリにはトークンを設定してください（プライベートには `repo` スコープが必要）。
- **診断情報に機密情報は含まれません**：エラーカードの「Copy diagnostics」にはエラー種別、説明、各ルートの試行履歴、時刻のみが含まれます。
- **オープンソース (Apache-2.0)**：全コードを公開しています。監査のうえ、ご自身でビルドすることも可能です。

## FAQ

<details>
<summary><strong>起動時に「Windows により PC が保護されました」と表示される</strong></summary>

コード署名証明書のない実行ファイルに対する SmartScreen の標準的な警告です。**詳細情報 → 実行** で起動できます。ブラウザのダウンロード警告では **保持** を選択してください。ソースは公開されているため、ご自身でビルドして利用することもできます。
</details>

<details>
<summary><strong>ホームが読み込めない・接続できないと表示される</strong></summary>

1. ネットワーク（Wi-Fi / 有線 / システムプロキシ / VPN）を確認します。
2. 左側の **Routes & Settings** を開き、**Speed test all** で各ルートの遅延を確認し、少なくとも 1 つのルートを有効にします。手動でルートを固定することもできます。
3. プロキシ環境ではシステムプロキシを切り替えて再テストするか、カスタムプレフィックスミラー（例：`https://your-mirror.example.com`）を追加してください。
4. エラーカードの **Copy diagnostics** をコピーして Issue に添付すると原因特定がスムーズです。
</details>

<details>
<summary><strong>「公式 API の匿名クォータを使い切りました」とは？</strong></summary>

GitHub の公式 API は未認証の場合 1 時間あたり 60 回に制限されています。使い切ると GitHarbor は自動的にミラー API ルートへ切り替え（上部にバナーを表示）、閲覧を継続できます。**Routes & Settings** で GitHub トークンを設定すると 5,000 回/時に拡大されます。
</details>

<details>
<summary><strong>トークンの作成方法と設定場所は？</strong></summary>

GitHub の **Settings → Developer settings → Personal access tokens** でトークンを作成します。公開リポジトリの読み取りのみならスコープ不要、プライベートリポジトリには `repo` を選択します。GitHarbor の **Routes & Settings → GitHub Token** に貼り付けて保存してください。
</details>

<details>
<summary><strong>ダウンロードしたファイルはどこに保存されますか？</strong></summary>

既定では `ダウンロード/GitHarbor`（Windows では通常 `C:\Users\<ユーザー名>\Downloads\GitHarbor`）に保存されます。「ダウンロード管理」画面の上部で保存先を確認・表示でき、記録のみ削除することも、ローカルファイルごと削除することもできます（削除は確認ダイアログ付き）。
</details>

<details>
<summary><strong>アプリのデータはどこにありますか？アンインストール方法は？</strong></summary>

- **インストーラー版**：`%APPDATA%\GitHarbor\`（`settings.json`、`downloads.json`、`api-cache.json`、`cache/avatars/`）。
- **ポータブル版**：exe と同じフォルダの `GitHarbor-Data/`。
- **設定の初期化**：「Routes & Settings → About」から実行可能。トークン、ブックマーク、ダウンロード記録は保持されます。
- **アンインストール**：Windows の設定 → アプリ、またはスタートメニューのアンインストーラーを使用します。完全に削除する場合は上記データフォルダも削除してください。
</details>

## ソースから実行・ビルド

動作環境：Windows 10 / 11（x64）、Node.js 20 以上、npm。

```bash
npm install          # 依存関係をインストール（.npmrc に Electron ミラー設定済み）
npm run dev          # Vite 開発サーバー + Electron を起動（ホットリロード）
npm test             # ユニットテストを実行
npm run build        # レンダラーのみビルド（dist/）
npm run dist         # レンダラーをビルドし、Windows 用インストーラーとポータブル版を release/ に生成
```

- `scripts/dist.mjs` はローカルの `node_modules/electron/dist` を優先使用します。NSIS / 7zip は既定で `npmmirror.com` ミラーを利用します（`ELECTRON_BUILDER_BINARIES_MIRROR` で上書き可能）。
- 出力先は `GITHARBOR_OUT_DIR` で変更可能です。`node scripts/dist.mjs nsis` / `node scripts/dist.mjs portable` で個別ビルドもできます。各ターゲットは `.cache/dist-out/` 配下の独立した一時フォルダーでビルドされ、完成した成果物だけが出力先へ移動されるため、Windows での連続ビルド時のファイルロック（`EBUSY`）を避けられます。
- 開発規約や UI 言語の追加手順は [CONTRIBUTING.md](CONTRIBUTING.md) を参照してください。

## テスト

| コマンド | 内容 |
| --- | --- |
| `npm test` | ユニットテスト 34 件（エラー分類、ルート URL 構築 / トークン分離、フェイルオーバー、レート制限、キャッシュ、ダウンロードなど） |
| `node scripts/e2e-run.cjs full` | 実際の Electron アプリでの E2E（ホーム、スマート入力、README、ファイルツリー、Issues、Releases、設定、404、検索） |
| `node scripts/e2e-extended.cjs` | 拡張 E2E（Release ディープリンク、実ダウンロードとバイト検証、ブックマーク、カスタムルート、戻る / 進む） |
| `node scripts/e2e-features.cjs` | オフラインで実行できる機能テスト（サイドバー折りたたみ、可変幅レイアウト、ダウンロード管理、マウスサイドボタン、英語 / 中国語の切り替え） |
| `node scripts/e2e-layout.cjs` | 複数ウィンドウサイズでのレイアウト監査（25 パターン） |
| `node scripts/capture-docs.cjs` | README 用スクリーンショットとバナーの再生成（ネットワークとビルド済み `dist/` が必要） |
| `node scripts/e2e-packaged.cjs` / `e2e-portable.cjs` | パッケージ済み exe / ポータブル版の起動スモークテスト |

## コントリビュート

バグ報告、機能提案、翻訳やドキュメントの改善、コード contribution を歓迎します。参加前に [CONTRIBUTING.md](CONTRIBUTING.md) をご一読ください。Issue は [Issue テンプレート](../../issues/new/choose) から作成し、Windows のバージョン、アプリのバージョン、可能であればエラーカードの診断情報を添えてください。コードを書かなくても、翻訳の改善やスクリーンショットの追加、使用感のフィードバックは大きな助けになります。

## ライセンスと謝辞

- [Apache License 2.0](LICENSE) で公開されています。Copyright © 2026 GitHarbor contributors。
- Electron、React、Vite、lucide-react、marked、DOMPurify、highlight.js、Fontsource（Manrope / JetBrains Mono）に感謝します。
- GitHarbor は独立したオープンソースプロジェクトであり、GitHub, Inc. とは提携していません。GitHub は GitHub, Inc. の商標です。
