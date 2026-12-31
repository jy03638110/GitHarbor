/** English copy for error states, retry labels and diagnostics. */
export default {
  // ---- error titles (electron/lib/errors.cjs)
  '请求超时': 'Request timed out',
  '无法连接到 GitHub 线路': 'Could not reach a GitHub route',
  'GitHub API 额度已用完': 'GitHub API quota exhausted',
  '没有找到对应内容': 'Content not found',
  '访问被拒绝': 'Access denied',
  'GitHub Token 无效': 'Invalid GitHub token',
  '内容受地区限制': 'Content unavailable in your region',
  'GitHub 服务暂时异常': 'GitHub is having trouble',
  '线路返回了无效内容': 'Route returned invalid content',
  '内容过大，无法在线预览': 'Content too large to preview',
  '请求未能完成': 'Request could not be completed',
  '出现未知错误': 'Something went wrong',

  // ---- OFFLINE
  '无法连接到任何 GitHub 线路，网络似乎不可用。': 'Could not connect to any GitHub route — your network appears to be offline.',
  '请确认 Wi-Fi 或网线已连接，并检查系统代理、VPN 或防火墙设置。恢复网络后点击「重试」。': 'Check your Wi-Fi or Ethernet connection, then review proxy, VPN or firewall settings. Click "Retry" once you are back online.',

  // ---- TIMEOUT
  '已尝试 {n} 条线路，均未在规定时间内响应。': ({ n }) => `Tried ${n} routes — none responded in time.`,
  '请求在规定时间内没有响应。': 'The request did not respond in time.',
  '当前网络可能较拥堵或线路暂时不可用。点击「重试」，或到「线路与设置」重新测速、切换线路。': 'Your network may be congested or the route is temporarily unavailable. Click "Retry", or run a speed test / switch routes in Routes & Settings.',

  // ---- NETWORK
  '已尝试 {n} 条可用线路，仍无法建立连接。': ({ n }) => `Tried ${n} available routes, but could not establish a connection.`,
  '无法建立到 GitHub 的网络连接。': 'Could not establish a network connection to GitHub.',
  '可能是网络受限或代理异常。请检查网络后在「线路与设置」测速，也可以添加自定义加速线路。': 'Your network may be restricted or the proxy is misbehaving. Check your connection and run a speed test in Routes & Settings, or add a custom mirror route.',

  // ---- RATE_LIMITED
  '当前线路的 GitHub API 请求额度已用完，{reset}。': ({ reset }) => `The GitHub API quota for this route is used up; it ${reset}.`,
  '当前线路的 GitHub API 请求额度已用完。': 'The GitHub API quota for this route is used up.',
  'Token 对应的额度已耗尽，请等待重置，或在「线路与设置」更换另一个 Token。镜像线路通常有独立且更充足的额度。': 'The quota for your token is exhausted. Wait for it to reset, or switch to another token in Routes & Settings. Mirror routes usually have separate, larger quotas.',
  '在「线路与设置」配置 GitHub Token，可将官方直连额度从 60 次/小时提升到 5,000 次/小时；也可以稍后重试或添加其他加速线路。': 'Add a GitHub token in Routes & Settings to raise the official quota from 60 to 5,000 requests/hour — or try again later / add another mirror route.',

  // ---- NOT_FOUND
  '仓库、文件或资源不存在，可能名称有误、已被删除或设为私有。': 'The repository, file or resource does not exist. The name may be misspelled, or it was deleted or made private.',
  '请检查仓库名和路径是否正确；私有仓库需要先在「线路与设置」配置有权限的 GitHub Token（仅直连时发送）。': 'Check the repository name and path. Private repositories require a GitHub token with access, configured in Routes & Settings (sent only over the direct route).',

  // ---- FORBIDDEN
  'GitHub 拒绝了本次请求，当前身份没有访问权限。': 'GitHub rejected the request — the current identity does not have access.',
  '如果访问的是私有或受限资源，请在「线路与设置」配置有权限的 GitHub Token；否则请稍后重试。': 'For private or restricted resources, add a GitHub token with access in Routes & Settings; otherwise try again later.',

  // ---- UNAUTHORIZED
  'GitHub 返回 401：当前配置的 Token 无效、已过期或已被撤销。': 'GitHub returned 401: the configured token is invalid, expired or revoked.',
  '请到「线路与设置」重新填写有效的 GitHub Token，或清除 Token 后继续匿名访问。': 'Enter a valid GitHub token in Routes & Settings, or clear the token to continue anonymously.',

  // ---- UNAVAILABLE
  '该资源因法律或地区原因无法访问（HTTP 451）。': 'This resource is unavailable for legal or regional reasons (HTTP 451).',
  '请尝试切换网络环境后重试。': 'Try again from a different network.',

  // ---- SERVER_ERROR
  'GitHub 或镜像线路返回了服务器错误。': 'GitHub or the mirror route returned a server error.',
  '这通常是暂时性的，请稍等片刻后点击「重试」。': 'This is usually temporary — wait a moment and click "Retry".',

  // ---- INVALID_RESPONSE
  '收到响应，但内容不是预期格式，可能被镜像错误页或网络劫持替换。': 'A response arrived in an unexpected format — a mirror error page or network hijack may have replaced it.',
  '请在「线路与设置」中切换或重新测速线路后重试。': 'Switch or re-test routes in Routes & Settings, then try again.',

  // ---- TOO_LARGE
  '该内容体积过大，无法在应用内完整加载。': 'This content is too large to load fully in the app.',
  '可以返回目录，使用「在 GitHub 打开」，或下载到本地后查看。': 'Go back to the directory, use "Open on GitHub", or download the file to view it locally.',

  // ---- REQUEST_FAILED / UNKNOWN
  '请求未能完成，请检查输入内容后重试。': 'The request could not be completed. Check your input and try again.',
  '若问题持续出现，可以到「线路与设置」切换线路。': 'If the problem persists, switch routes in Routes & Settings.',
  '发生了意外错误，操作没有完成。': 'An unexpected error occurred and the action did not finish.',
  '请重试；若问题持续出现，可以在「线路与设置」中测速并切换线路。': 'Please try again. If it keeps happening, run a speed test and switch routes in Routes & Settings.',

  // ---- client / IPC validation messages
  '请求失败': 'Request failed',
  '未连接桌面服务': 'Desktop service not connected',
  '请通过 GitHarbor 桌面应用启动，而不是直接在浏览器中打开。': 'Launch the GitHarbor desktop app instead of opening this page in a browser.',
  '运行 GitHarbor.exe，或在开发模式下使用 npm run dev。': 'Run GitHarbor.exe, or use npm run dev during development.',
  '请求在本地处理时出现异常。': 'Something went wrong while handling the request locally.',
  '请重试；若问题持续出现，请重启 GitHarbor。': 'Try again; if the problem persists, restart GitHarbor.',
  '收到的数据无法解析，可能被镜像错误页或网络劫持替换。': 'The received data could not be parsed — a mirror error page or network hijack may have replaced it.',
  '仓库名称无效': 'Invalid repository name',
  '仓库名应形如 owner/repo，仅可包含字母、数字、点、连字符与下划线。': 'Repository names look like owner/repo and may only contain letters, digits, dots, hyphens and underscores.',
  '请返回首页重新输入。': 'Return to the home page and enter it again.',
  '下载未能启动': 'Download could not start',
  '操作失败': 'Action failed',
  '无法与桌面服务通信。': 'Could not communicate with the desktop service.',
  '请重试，或重启 GitHarbor。': 'Try again, or restart GitHarbor.',
  '无效的请求类型。': 'Invalid request type.',
  '请返回首页后重试。': 'Return to the home page and try again.',
  '无效的 API 路径。': 'Invalid API path.',
  '无效的仓库名称。': 'Invalid repository name.',
  '仓库名应形如 owner/repo。': 'Repository names look like owner/repo.',
  '缺少分支或提交信息。': 'Missing branch or commit information.',
  '请刷新仓库后重试。': 'Refresh the repository and try again.',
  '下载参数无效。': 'Invalid download parameters.',
  '请返回版本发布页后重新点击下载。': 'Return to the Releases tab and click Download again.',
  '无法删除本地文件。': 'Could not delete the local file.',
  '文件可能正被其他程序占用，请关闭后重试；也可以先只移除下载记录。': 'The file may be open in another program. Close it and try again — or remove only the download record.',
  '没有已启用的访问线路，无法发起请求。': 'No access route is enabled, so the request cannot be sent.',
  '请前往「线路与设置」启用至少一条线路，或让当前手动锁定的线路保持启用状态，然后重试。': 'Open Routes & Settings and enable at least one route (or keep the manually locked route enabled), then try again.',
  '下载已取消。': 'Download cancelled.',
  '未完成的临时文件已清理，你可以随时重新下载。': 'The partial temporary file was cleaned up; you can download again anytime.',
  'GitHub 返回：{message}': ({ message }) => `GitHub responded: ${message}`,

  // ---- ErrorState UI
  '立即重试': 'Retry now',
  '重新连接': 'Reconnect',
  '网络恢复后重试': 'Retry when online',
  '重新检查额度': 'Recheck quota',
  '稍后重试': 'Try again later',
  '换一条线路重试': 'Retry on another route',
  '正在重试…': 'Retrying…',
  '复制错误类型、线路尝试记录与时间，便于排查': 'Copy the error type, route attempts and time for troubleshooting',
  '复制诊断': 'Copy diagnostics',
  '详细信息': 'Technical details',
  'GitHarbor 诊断信息': 'GitHarbor diagnostics',
  '错误类型: {code} ({title})': ({ code, title }) => `Error type: ${code} (${title})`,
  '说明: {message}': ({ message }) => `Message: ${message}`,
  '时间: {time}': ({ time }) => `Time: ${time}`,
  '详情:\n{detail}': ({ detail }) => `Details:\n${detail}`,
  '对话框': 'Dialog',
  'GitHub 桌面工作台': 'GitHub workbench',
  '（暂无正文）': '(No content)',
};
