账号注册与 Token 设置指南

给 DSH 发布插件用。
目标：准备 GitHub 账号和 npm 账号，各生成一把临时 token，发布完立刻删掉。
记住一句话：账号是你的家门，token 是临时配的钥匙，只交给发布插件用，用完就删。

一、开始前准备

一个常用邮箱（能收验证码）。
想好两个用户名，建议一致：GitHub 用户名、npm 用户名。
npm 的作用域就是 npm 用户名：用户名是「你的用户名」，包名就是「@你的用户名/xxx」。
token 等同密码：只在浏览器页面生成、只贴进发布页，不要发到聊天、不要写进代码或文件。

二、注册 GitHub（已有账号跳过）

1. 打开 https://github.com/signup
2. 按页面提示填邮箱、密码、用户名。用户名只能用字母、数字、短横线，它会成为你的仓库地址：github.com/你的用户名。
3. 完成邮箱验证码。能打开 github.com/你的用户名 这个个人页，就算注册成功。

遇到「访问暂时受限 / Access temporarily limited」：这是 GitHub 的风控，不是网络坏了。

换手机热点或家里宽带直连，关掉共享代理或 VPN。
用无痕窗口、不带插件的浏览器，手动慢慢填，别用脚本。
失败后停 30 分钟到几小时再试，连续重试只会更严。

建议开启两步验证：右上头像 → Settings → Password and authentication。

三、注册 npm（已有账号跳过）

1. 打开 https://www.npmjs.com/signup
2. 填用户名、邮箱、密码。用户名就是以后的作用域，起好后不要随意改。
3. 去邮箱点验证链接。
4. 建议开启两步验证：头像 → Account → Two-factor authentication，用手机验证器或 WebAuthn 密钥绑定。
5. 注册完回到发布页，在「npm 作用域」里填你的 npm 用户名，点「检查账号」。

注意：新账号还没有公开包时，插件会显示「未知（没有公开包，无法判定）」。这是正常提示，不是出错。发过第一个包之后再检查就会变成「已就绪」。

四、生成 GitHub Token（给发布插件用）

推荐用 classic token，勾 repo，再勾 workflow。

1. 登录 GitHub → 右上头像 → Settings → 左侧最下方 Developer settings。
2. Personal access tokens → Tokens (classic) → Generate new token → Generate new token (classic)。
3. Note：起个能认出来的名字，比如「发布插件临时令牌」。
4. Expiration：选 7 days（临时钥匙，越短越好）。
5. Select scopes：勾 repo，再勾 workflow。
   repo 下面的 5 个子项会自动勾上，不用取消。其它项（admin:org 等）都不用勾。
   为什么还要 workflow：市场 PR 之前会先把 fork 的主分支和上游对齐，上游改过 .github/workflows 时，这一步需要 workflow 权限；没勾也能发布，但遇到这种情况要手动到 fork 页面点 Sync fork。
6. 点 Generate token，立刻复制 ghp_ 开头的字符串。
   只显示这一次，关掉页面就再也看不到。
   如果没保存，只能删掉重新生成一个。

为什么不用 Fine-grained token：发布插件要建新仓库、推文件、向市场仓库提 PR。Fine-grained 至少要开 Administration、Contents、Pull requests 三项读写，实测写入仓库仍可能报 403。classic 勾 repo 最稳。

直达链接：https://github.com/settings/tokens/new?scopes=repo,workflow

五、生成 npm Token（给发布插件用）

1. 登录 https://www.npmjs.com → 右上头像 → Access Tokens → Generate New Token → 选 Granular Access Token。
2. General：
   Token name 填「发布插件临时令牌」（可自定义）。
   Description 可留空，或写「发布插件临时发布令牌」。
   Bypass two-factor authentication (2FA)：勾上。插件直接发布会发请求，中间不会弹一次性验证码；不勾的话发布会因要求 OTP 而失败。
   Allowed IP ranges：留空。
3. Packages and scopes：
   Permissions 选 Read and write (publish and stage)。不要选 stage only，那个只能传到暂存区、发不出去。
   Select packages 选 Only select packages and scopes，在搜索框里选「@你的npm用户名」。不要选 All packages。
   Organizations：保持 No access。
4. Expiration：选 30 days（或 7 days）。
   页面上会出现黄色提示 This token will be revoked in January 2027 ...：这是正常提示，勾了 Bypass 2FA 且能直接发布的 token，会在 2027 年初（公告明确为 2027-02-28）被统一吊销。这次一次性发布不受影响，临时 token 本来用完就删。
5. 点 Generate token，立刻复制 npm_ 开头的字符串（只显示这一次）。

六、把 Token 填进发布页

1. 打开 DSH 左侧「发布」页，滚到下方「凭据（存本机）」区。
2. GitHub PAT：粘贴 ghp_...，登录名填 GitHub 用户名。
3. npm token：粘贴 npm_...，登录名填 npm 用户名。
4. 先点「检查能否建仓」：它只做一次探测，不会真的创建仓库。出现绿色提示后再点「保存凭据」。
5. token 只存在本机 %DSH_PROFILE_DIR%\publish-console\credentials.json，页面只显示后四位，导出的文件里没有它们。

七、发布完：马上删掉两把钥匙

1. 确认发布完成，三处地址都能打开：GitHub 仓库、npm 包页、市场 PR。
2. 回 GitHub：Settings → Developer settings → Tokens (classic) → 找到这枚 token → Delete。
3. 回 npm：Access Tokens → 找到这枚 token → Delete。
4. 回发布页点「删除并复核」：插件会删掉本地文件，再用旧 token 请求一次；返回 401 才算真的失效。若提示「仍然有效」，去对应后台确认已吊销。

八、速查

GitHub token：Settings → Developer settings → Tokens (classic)；有效期 7 days；勾 repo 和 workflow；生成后复制 ghp_...
GitHub 市场 PR 报 workflow scope：给 token 补勾 workflow 重新生成，或在 fork 页面点 Sync fork 后再发布。
npm token：npmjs.com → Access Tokens → Granular Access Token；有效期 30 days（或 7 days）；Read and write (publish and stage)，选「@你的npm用户名」；勾 Bypass 2FA，IP 留空，Organizations 不授权；生成后复制 npm_...
发布完：后台删除 + 页面点「删除并复核」。

九、常见问题

npm 账号显示「未知」：新账号没有公开包，npm 搜索查不到，无法判定；发过包后点「检查账号」会变「已就绪」。和 npm 新政策无关。
GitHub 注册显示「访问暂时受限」：见第二节的风控处理。
npm 发布报错 two-factor authentication：token 没勾 Bypass 2FA，回第五节重新生成。
npm 发布报 E403 / 权限不足：token 选成了 stage only 或没包含这个 scope，重新生成并选 Read and write (publish and stage)＋对应 scope。
GitHub 报 403 Resource not accessible by personal access token：用 fine-grained token 或少了 repo，换成 classic token 并勾 repo。
以后怎么办：Bypass 2FA 的直接发布 token 会在 2027-02-28 后全部失效；长期自动化发布改用 trusted publishing（OIDC）或 staged publishing（人工 2FA 审批）。
