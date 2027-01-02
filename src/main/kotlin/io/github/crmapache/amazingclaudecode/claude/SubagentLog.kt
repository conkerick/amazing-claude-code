package io.github.crmapache.amazingclaudecode.claude

import java.io.File

/**
 * What one subagent did, for the window its card opens (see SubagentWindow in the panel).
 *
 * The card's own log is a line per call, kept while the agent worked and gone with the tab: a conversation
 * opened from the history never had it. The CLI writes the whole of it down - every word, every call with its
 * result - into `<conversation>/subagents/agent-<agentId>.jsonl`, an ordinary transcript, and that is what is
 * read here. A workflow's agents lie one folder deeper and are read differently: see [WorkflowAgents].
 */
internal object SubagentLog {

    /** A page of that transcript, its end when [before] is null - or null when this machine has no such file. */
    fun page(workingDirectory: String?, conversationId: String?, agentId: String, before: String?): ClaudeHistory.Page? =
        fileOf(ClaudeHistory.directoriesFor(workingDirectory), conversationId, agentId)
            ?.let { ClaudeHistory.subagent(it, before) }

    /** Apart from where the CLI keeps its projects, so a test can hand it a folder of its own. */
    internal fun fileOf(projects: List<File>, conversationId: String?, agentId: String): File? {
        if (!WorkflowAgents.isAgentName(agentId)) return null

        return WorkflowAgents.conversationsOf(projects, conversationId)
            .map { File(it, "subagents/agent-$agentId.jsonl") }
            .firstOrNull { it.isFile }
    }
}
