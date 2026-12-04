# HANDOFF — 缶ログ・酒ログ
更新：2026-12-04 JST（自動収集の初回後）
引渡し元：Claude Code／次の担当：未指定
編集状態：飲酒終了の確認（最後の1本から1時間）を公開済み（版 2026-12-04-reminder）。iOS のビルドと実機の通知は未確認
作業ルート：.（ローカル保存先は導入一覧を参照）
Gitブランチ：claude/canned-alcohol-app-review-jo7w7y（作業ブランチ claude/vigilant-albattani-kbmbov から早送りで取り込み）
HEAD：このコミット。gh-pages：addbb70（版 2026-12-04-reminder・辞書599件。旧 beer-catalog.js は残置）

## 現在の作業
- 飲酒終了の確認：Web版はホームの表示を6時間→1時間、iOS版は1時間後のローカル通知（1回、缶追加で付け替え、終了で取り消し）。公開済み。
## 完了・未完了
- 完了：anlog-app 3cc07a7 の `beer-live-barcode.js`・`beer-camera-ui.js` をそのまま移植（移植前は同一内容と確認）。
- 完了：辞書を `beer-save/beer-catalog.json` に変更（522件・内容は同じ）。`beer-catalog.js` は削除（ユーザー承認済み）。
- 完了：`beer-save/kanlog-catalog.js` を追加。起動時に取得 → 失敗時は IndexedDB の前回分。iOS は公開中のWeb版から取得し、失敗時は保存分とアプリ内の確認日が新しいほう（ユーザー承認済み）。
- 完了：辞書だけの更新では版番号を変えない＝「新しい版があります」は出ない。sw.js は辞書をネットワーク優先で保存。
- 完了：版 2026-12-04-catalog（5か所）。log.html は index.html と同一。
- 完了：`.github/workflows/update-catalog.yml`（開発ブランチ側が元）。1日・15日に収集し、変更時は開発ブランチへ直接コミット＋gh-pages へ辞書だけ反映（ユーザー承認済み）。件数減少・形式不正なら停止。
- 完了（調査）：PB。トップバリュは自動収集できる見込み（robots.txt は特定のbotのみ拒否、一覧にJAN、詳細に規格・JAN・kcal・純アルコール量g。度数%は載らず g÷(mL×0.8) で計算が必要。お酒類212件・ビール類30件、単品の缶は推定70件前後）。セブンプレミアムはJAN・度数なし（画像名がJANらしいのは推測）、ファミマは度数ありJANなし→自動収集は不可。ローソン・西友は未確認。
- 完了：`tools/catalog/sources/topvalu.py` を追加し、収集対象に追加（ユーザー指示）。度数は純アルコール量から計算。試し実行（--dry-run）で単品の缶69件、エラー0件。辞書はまだ書き換えていない。
- 完了：`kanlog-app.js` の `syncReminder` が通知時刻を iOS へ送る（`window.webkit.messageHandlers.kanlogReminder`）。`ios/KanLog/WebViewController.swift` に `FinishReminder`（UNUserNotificationCenter）。Swift はこの環境でビルド未確認。
## 次の具体的作業
0. Mac で開発ブランチを git pull し、Xcode でビルド・実機確認（通知の許可、1時間後の通知、缶追加で付け替え、終了で取り消し）。ビルドできなければエラーを見て直す。
1. 12/15 の定期実行の結果を確認する（Actions「Update barcode catalog」）。
2. 実機で、カメラの読み取り（縦向き・斜め・暗所）と iOS 版の辞書取得を確認する。iOS 版へ入れるときはビルド番号を上げて再アーカイブする。
3. gh-pages の旧 beer-catalog.js は、前の版の利用者がいなくなった頃に削除してよいか確認する。
## 変更ファイル
- beer-save：beer-live-barcode.js、beer-camera-ui.js、kanlog-catalog.js（新規）、beer-catalog.json（旧 .js）、kanlog-app.js、index.html、log.html、sw.js、kanlog-maintenance.js、kanlog-release.json
- tools/catalog：update_catalog.py、sources/kirin.py、README.md／ios：README.md、KanLog/BundleSchemeHandler.swift／.github/workflows/update-catalog.yml
## 検証
- 今回（飲酒終了の確認・Chromium）：Web版は30分で非表示・61分で表示。iOS の受け口を模した確認で、開いた直後に予約、缶追加で60分後へ付け替え、終了で取り消し、時刻を過ぎていれば予約しない（iOS側で無視）。実機の通知は未確認。
- 今回（Node）：読み込み処理11件OK（Web通信あり・なし・保存なし・壊れた辞書・404・iOS の各順番）。収集スクリプトの読み書きは往復で同一、キリンの既存番号134件は変更前と同数。
- 今回（Web・Chromium・スマホ幅）：522件表示、JAN 4901004006714→アサヒスーパードライ、お知らせ非表示、サーバー停止後と辞書だけ取得失敗時も522件。
- 今回（公開後・Chromium）：公開版で版 2026-12-04-catalog、辞書は beer-catalog.json から522件、JAN照合OK、お知らせ非表示、エラーなし。beer-catalog.json は access-control-allow-origin: * 。
- 今回（自動収集の初回・run 47313808716）：全手順成功。開発ブランチ 84671d5・gh-pages 520b747 とも beer-catalog.json だけの変更。辞書 522→599件（トップバリュ69・アサヒ+7・キリン+1）、全メーカーのエラー0。公開版は数分で599件になり、JAN 4549414448603→トップバリュ ストロング レモン、お知らせ非表示。GITHUB_TOKEN の push でも Pages が更新されることを確認。
- 今回（手元の複製）：ワークフローの公開前チェック・開発ブランチへのコミット・辞書だけの gh-pages 反映・同内容で何もしない・件数減少で停止を確認。GitHub 上での実行は未実施。
- 未実施：実機のカメラ読み取り、iOS での辞書取得。移植元の合成テスト（20場面）はこのリポジトリにないため未実施。
## 必要な参照先
- `tools/catalog/README.md`、`ios/README.md` の関連節。
