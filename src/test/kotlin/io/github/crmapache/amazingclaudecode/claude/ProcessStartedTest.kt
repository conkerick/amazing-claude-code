package io.github.crmapache.amazingclaudecode.claude

import com.intellij.openapi.util.SystemInfo
import com.intellij.testFramework.fixtures.BasePlatformTestCase
import java.io.File
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.putJsonArray

/**
 * Every process a tab raises is announced, with what its totals start from - see feed/turnSpend.ts.
 *
 * Through the real hub, over a stand-in for the CLI that stays up reading its input; what the CLI would say back
 * is fed by hand.
 */
class ProcessStartedTest : BasePlatformTestCase() {

    private class Recorder(override val id: String) : SessionClient {
        val received = CopyOnWriteArrayList<String>()

        override fun deliver(messages: List<String>) {
            received += messages
        }
    }

    private lateinit var script: File
    private var executableBefore = ""

    /** A tab of this test's own: the hub and its journals outlive a test (see CarryOnFlowTest). */
    private val tab = "process-started-${UUID.randomUUID()}"

    override fun setUp() {
        super.setUp()
        project.basePath?.let { File(it).mkdirs() }
        executableBefore = ClaudePreferences.executablePath
        script = fakeCli()
        ClaudePreferences.executablePath = script.absolutePath
    }

    override fun tearDown() {
        try {
            runCatching { ClaudeSessionHub.getInstance(project).closeSession(tab) }
            ClaudePreferences.executablePath = executableBefore
            script.delete()
        } finally {
            super.tearDown()
        }
    }

    /** Reads its input to the end when launched as a conversation, answers a look at `--help` at once. */
    private fun fakeCli(): File = if (SystemInfo.isWindows) {
        File.createTempFile("fake-claude", ".cmd").apply {
            writeText(
                listOf(
                    "@echo off",
                    "if \"%~1\"==\"--help\" (echo --input-format& exit /b 0)",
                    "findstr \"^\" >nul",
                ).joinToString("\r\n", postfix = "\r\n"),
            )
        }
    } else {
        File.createTempFile("fake-claude", ".sh").apply {
            writeText("#!/bin/sh\n[ \"\$1\" = \"--help\" ] && echo --input-format && exit 0\nexec cat > /dev/null\n")
            setExecutable(true)
        }
    }

    private fun kinds(recorder: Recorder): List<String> = recorder.received
        .filter { it.contains("\"sessionId\":\"$tab\"") }
        .mapNotNull { message ->
            when {
                message.contains("\"type\":\"promptEcho\"") -> "prompt"
                !message.contains("\"type\":\"processStarted\"") -> null
                message.contains("\"continued\":true") -> "continued"
                else -> "fresh"
            }
        }

    fun testANewConversationStartsFromZeroAndOneRaisedAgainDoesNot() {
        val recorder = Recorder("desk-$tab")
        val hub = ClaudeSessionHub.getInstance(project).also {
            it.register(recorder)
            it.attach(recorder.id)
        }

        // The echo is what puts the message into the journal, and the order beside it is half of what is checked.
        val echo = buildJsonObject {
            putJsonArray("tokens") {}
            putJsonArray("quotes") {}
        }

        hub.prompt(tab, "first", echo = echo)
        val session = hub.conversations.conversation(tab)!!
        session.heard("""{"type":"system","subtype":"init","session_id":"conv-$tab","model":"claude-opus-5-6"}""" + "\n")
        session.heard("""{"type":"result","subtype":"success","is_error":false,"result":"done","duration_ms":10}""" + "\n")

        // Put to sleep the way an idle tab is: nobody is told, and the next message raises another process.
        assertTrue(hub.conversations.sleep(tab) { true })
        hub.prompt(tab, "second", echo = echo)

        assertEquals(listOf("prompt", "fresh", "prompt", "continued"), kinds(recorder))

        // A client that connects later is handed the same story: the journal holds it between the turns.
        val late = Recorder("phone-$tab")
        hub.register(late)
        hub.attach(late.id)
        assertEquals(listOf("prompt", "fresh", "prompt", "continued"), kinds(late))
    }
}
