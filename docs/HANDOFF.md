# HANDOFF — 缶ログ・酒ログ
更新：2026-12-04 JST
引渡し元：Claude Code／次の担当：未指定
編集状態：バーコード改善の移植と、商品辞書の切り離し（月2回の自動収集・辞書だけの自動公開）を実装。未公開
作業ルート：.（ローカル保存先は導入一覧を参照）
Gitブランチ：claude/vigilant-albattani-kbmbov（開発ブランチ claude/canned-alcohol-app-review-jo7w7y の 831f761 から分岐）
HEAD：このコミット。gh-pages：681cd36（版 2026-11-05-trend・辞書522件、変更なし）

## 現在の作業
- 開発ブランチへの取り込みと公開（アプリ本体＋gh-pages のワークフロー差し替え）は、ユーザーの確認待ち。
## 完了・未完了
- 完了：anlog-app 3cc07a7 の `beer-live-barcode.js`・`beer-camera-ui.js` をそのまま移植（移植前は同一内容と確認）。
- 完了：辞書を `beer-save/beer-catalog.json` に変更（522件・内容は同じ）。`beer-catalog.js` は削除（ユーザー承認済み）。
- 完了：`beer-save/kanlog-catalog.js` を追加。起動時に取得 → 失敗時は IndexedDB の前回分。iOS は公開中のWeb版から取得し、失敗時は保存分とアプリ内の確認日が新しいほう（ユーザー承認済み）。
- 完了：辞書だけの更新では版番号を変えない＝「新しい版があります」は出ない。sw.js は辞書をネットワーク優先で保存。
- 完了：版 2026-12-04-catalog（5か所）。log.html は index.html と同一。
- 完了：`.github/workflows/update-catalog.yml`（開発ブランチ側が元）。1日・15日に収集し、変更時は開発ブランチへ直接コミット＋gh-pages へ辞書だけ反映（ユーザー承認済み）。件数減少・形式不正なら停止。
- 完了（調査）：PB。トップバリュは自動収集できる見込み（robots.txt は特定のbotのみ拒否、一覧にJAN、詳細に規格・JAN・kcal・純アルコール量g。度数%は載らず g÷(mL×0.8) で計算が必要。お酒類212件・ビール類30件、単品の缶は推定70件前後）。セブンプレミアムはJAN・度数なし（画像名がJANらしいのは推測）、ファミマは度数ありJANなし→自動収集は不可。ローソン・西友は未確認。
- 完了：`tools/catalog/sources/topvalu.py` を追加し、収集対象に追加（ユーザー指示）。度数は純アルコール量から計算。試し実行（--dry-run）で単品の缶69件、エラー0件。辞書はまだ書き換えていない。
## 次の具体的作業
1. トップバリュの69件を今の辞書に入れるか（手で実行するか、公開後の自動収集に任せるか）はユーザーの判断待ち。
2. 公開時は beer-save 一式に加え、`.github/workflows/update-catalog.yml` を gh-pages へ反映する。gh-pages に旧 `beer-catalog.js` が残っても害はない（削除は別途確認）。
3. 公開後に Actions を手動実行し、gh-pages への辞書の反映と Pages の更新を確認する（GITHUB_TOKEN の push で Pages が更新されるかは未確認）。
4. 確認済み：iOS の取得先 https://hijikilabo.github.io/sake-log/ は200で、access-control-allow-origin: * 。
## 変更ファイル
- beer-save：beer-live-barcode.js、beer-camera-ui.js、kanlog-catalog.js（新規）、beer-catalog.json（旧 .js）、kanlog-app.js、index.html、log.html、sw.js、kanlog-maintenance.js、kanlog-release.json
- tools/catalog：update_catalog.py、sources/kirin.py、README.md／ios：README.md、KanLog/BundleSchemeHandler.swift／.github/workflows/update-catalog.yml
## 検証
- 今回（Node）：読み込み処理11件OK（Web通信あり・なし・保存なし・壊れた辞書・404・iOS の各順番）。収集スクリプトの読み書きは往復で同一、キリンの既存番号134件は変更前と同数。
- 今回（Web・Chromium・スマホ幅）：522件表示、JAN 4901004006714→アサヒスーパードライ、お知らせ非表示、サーバー停止後と辞書だけ取得失敗時も522件。
- 今回（手元の複製）：ワークフローの公開前チェック・開発ブランチへのコミット・辞書だけの gh-pages 反映・同内容で何もしない・件数減少で停止を確認。GitHub 上での実行は未実施。
- 未実施：実機のカメラ読み取り、iOS での辞書取得。移植元の合成テスト（20場面）はこのリポジトリにないため未実施。
## 必要な参照先
- `tools/catalog/README.md`、`ios/README.md` の関連節。
