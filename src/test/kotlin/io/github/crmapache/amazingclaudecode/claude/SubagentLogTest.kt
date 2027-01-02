package io.github.crmapache.amazingclaudecode.claude

import java.io.File
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Finding a subagent's own transcript and paging it - the shapes are the ones CLI 2.1.358 writes. */
class SubagentLogTest {

    private val project = kotlin.io.path.createTempDirectory("subagent-log").toFile()

    @AfterTest
    fun cleanUp() {
        project.deleteRecursively()
    }

    private fun transcript(conversation: String, agent: String, vararg lines: String): File =
        File(project, "$conversation/subagents/agent-$agent.jsonl").apply {
            parentFile.mkdirs()
            writeText(lines.joinToString("\n", postfix = "\n"))
        }

    private fun said(number: Int) =
        """{"parentUuid":null,"isSidechain":true,"agentId":"a1","type":"assistant","uuid":"u$number","message":{"content":[{"type":"text","text":"step $number"}]}}"""

    @Test
    fun `the tab's own conversation is looked into first`() {
        transcript("conversation-a", "a1", said(1))
        val own = transcript("conversation-b", "a1", said(2))

        assertEquals(own, SubagentLog.fileOf(listOf(project), "conversation-b", "a1"))
    }

    // A conversation carried on under another id, or a fork: the agent lies where it was launched.
    @Test
    fun `an agent of another conversation is still found`() {
        val file = transcript("conversation-a", "a1", said(1))

        assertEquals(file, SubagentLog.fileOf(listOf(project), "conversation-b", "a1"))
        assertEquals(file, SubagentLog.fileOf(listOf(project), null, "a1"))
    }

    @Test
    fun `a name that is not a name opens nothing`() {
        transcript("conversation-a", "a1", said(1))

        assertNull(SubagentLog.fileOf(listOf(project), "conversation-a", "../subagents/agent-a1"))
        assertNull(SubagentLog.fileOf(listOf(project), "conversation-a", ""))
        assertNull(SubagentLog.fileOf(listOf(project), "conversation-a", "a2"))
    }

    // Every line of it is marked as a side conversation, which the search and the forks skip - a page must not.
    @Test
    fun `the end comes first and the cursor leads to the rest`() {
        val file = transcript("conversation-a", "a1", *(1..70).map(::said).toTypedArray())

        val last = ClaudeHistory.subagent(file, before = null)
        assertTrue(last.lines.last().contains("step 70"))
        val cursor = assertNotNull(last.cursor)

        val first = ClaudeHistory.subagent(file, before = cursor)
        assertTrue(first.lines.first().contains("step 1\""))
        assertNull(first.cursor)
        assertEquals(70, last.lines.size + first.lines.size)
    }
}
