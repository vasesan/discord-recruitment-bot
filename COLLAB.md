# ばーせbot 共同開発

ベースは稼働確認した 212e163（表示 Ver.2.6）。現行の運用手順はこのファイルを参照。

- Codex は codex/work、Claude は claude/work で編集。別の作業ツリーには書き込まない。
- 作業前に git status と git fetch origin で他の変更を確認。src/index.js が重なる場合は担当関数を明記し、新機能は src/ 配下の別ファイルに切り出す。
- Node.js 22.12 以降と pnpm 11.7.0 を使用。pnpm install --frozen-lockfile の後に node --test test/*.test.js を実行。開発用フォルダーで本番トークンを使わない。
- 各ブランチから統合用の collab/setup に変更を集める。レビューとテスト後、運営者が選んだコミットを production に反映。main は移行前の履歴を保つ。強制プッシュ禁止。
- production に書き込める人は Bot の権限を使えるため、更新担当を限定する。公開リポジトリに .env、鍵、認証情報、相談内容、実データを含めない。

## 初回の切り替え

Ubuntu 22.04 の既存 VPS 上で production の確認済みコミットを新規フォルダーに取得し、root で python3 -B ops/install.py 新サーバーID を実行。対象を確認し YES と入力。
旧Botの Docker コンテナから Node、依存パッケージ、yt-dlp、必要な環境変数を取り出す。ffmpeg、Open JTalk、辞書、音声、フォントを apt で導入。旧版とハッシュや依存関係が違う場合は中止。
既存の旅行サービスには変更を加えない。新規カテゴリ1、チャンネル13、ロール12を作成し、旧Botを停止して専用ユーザー vasebot の systemd サービスに切り替える。旧メンバー履歴とMP3は引き継がない。
管理画面は VPS 内の 127.0.0.1:18300 のみ。従来の公開URLは停止。PCで ssh -N -L 127.0.0.1:18300:127.0.0.1:18300 root@VPSのIP を実行し http://127.0.0.1:18300/ に既存パスワードで接続。ユーザー名は admin。
自動更新の確認は systemctl status vasebot vasebot-update.timer と journalctl -u vasebot-update.service -n 30 で行う。
5分ごとに GitHub の production を取得。先に進む更新だけを受け付け、依存関係を固定して別ユーザーでテストする。対象は src の JS・CJS・JSON、test、help.md。管理画面から保存したヘルプを優先。依存関係や ops 自体の更新は別途手作業で適用。
起動確認に失敗した版は再試行せず、直前のコードを復元。データ変更やDiscord上の操作は自動では元に戻らない。
旧Docker版へ戻す場合は systemctl disable --now vasebot-update.timer を実行し、進行中の更新が終了してから systemctl disable --now vasebot を実行。停止を確認後 docker start discord-recruitment-bot-bot-1 を実行。新旧の二重起動は禁止。
