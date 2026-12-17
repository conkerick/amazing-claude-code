package io.github.crmapache.amazingclaudecode.claude

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import java.nio.file.Files
import java.util.UUID

/**
 * A new tab's conversation is on disk before the turn that started it ends (see ClaudeSession.onConversationBorn).
 *
 * Windows restarted in the middle of a first turn seven minutes long, and the tab came back without its conversation:
 * the list on disk had been written as the message went out - before the process named the conversation - and nothing
 * wrote it again until the end of the turn, which never came. A tab with no conversation, draft or name of its own is
 * not brought back (TabMemory.restorable), so the strip came back without it.
 *
 * No process comes up here: the line that names the conversation is handed to the conversation the way its process
 * would hand it, and nothing after it - no result, no other change, no closing of the project.
 */
class NewConversationRememberedTest : BasePlatformTestCase() {

    /** A tab of this test's own: the light project, and the hub with it, outlives a test. */
    private val tab = "remembered-${UUID.randomUUID()}"

    /** The setting as it was - null until setUp got as far as reading it, and then nothing is put back. */
    private var restoreBefore: Boolean? = null

    override fun setUp() {
        super.setUp()
        restoreBefore = ClaudePreferences.restoreTabs
        ClaudePreferences.restoreTabs = true
    }

    override fun tearDown() {
        try {
            restoreBefore?.let { before ->
                try {
                    ClaudeSessionHub.getInstance(project).closeSession(tab)
                } finally {
                    ClaudePreferences.restoreTabs = before
                }
            }
        } finally {
            super.tearDown()
        }
    }

    fun testANewConversationIsOnDiskBeforeItsFirstTurnEnds() {
        val hub = ClaudeSessionHub.getInstance(project)
        val conversation = "conv-${UUID.randomUUID()}"

        // A new tab and its first message: the turn's status goes out before the process has named anything.
        hub.tabs.open(id = tab)
        hub.sendStatus(tab, SessionSnapshot.STATUS_RUNNING)
        hub.conversations.setEffort(tab, "low", remember = false)

        // The process names the conversation, and the turn goes on.
        hub.conversations.conversation(tab)!!.heard("""{"type":"system","subtype":"init","session_id":"$conversation"}""" + "\n")

        val saved = rememberedTab(conversation)
        assertNotNull("the tab is on disk with its conversation", saved)
        // And it is a tab that comes back after a restart.
        val back = TabMemory.restorable(TabMemory.State(active = null, tabs = listOf(saved!!), closed = emptyList()))
        assertEquals(listOf(conversation), back.tabs.map { it.conversationId })
    }

    /** The test's tab as the file holds it once it holds [conversation] - the write waits a moment (WRITE_DELAY_MS). */
    private fun rememberedTab(conversation: String): TabMemory.Tab? {
        val file = TabMemory.fileFor(project.basePath)
        val deadline = System.currentTimeMillis() + 5_000

        while (System.currentTimeMillis() < deadline) {
            // Read the NIO way: on Windows it leaves the file free to be replaced, as the memory replaces it on
            // every write - a plain stream held open at that moment would fail the write, and it is not retried.
            val saved = runCatching { TabMemory.decode(Files.readString(file.toPath())) }.getOrNull()
                ?.tabs
                ?.firstOrNull { it.id == tab && it.conversationId == conversation }
            if (saved != null) {
                return saved
            }
            Thread.sleep(50)
        }

        return null
    }
}
