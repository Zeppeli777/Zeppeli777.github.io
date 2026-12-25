import path from 'node:path'
import { parseSubmitArgs, runSubmitCli } from './submit/cli'
import { pushToGateway } from './submit/draft-pr'
import { prepareSubmission, pushSubmission } from './submit/pipeline'
import type { PrepareResult, PushOptions, PushResult } from './submit/types'

export { parseSubmitArgs, prepareSubmission, pushSubmission, pushToGateway }
export type { PrepareResult, PushOptions, PushResult }

const isCliEntry = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (isCliEntry) {
  await runSubmitCli(process.argv.slice(2))
}
