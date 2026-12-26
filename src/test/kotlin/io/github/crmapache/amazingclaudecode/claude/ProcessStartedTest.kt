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
    private val joined = mutableListOf<String>()

    /** A tab of this test's own: the hub and its journals outlive a test (see CarryOnFlowTest). */
    private val tab = "process-started-${UUID.randomUUID()}"

    override fun setUp() {
        super.setUp()
        project.basePath?.let { File(it).mkdirs() }
        executableBefore = ClaudePreferences.executablePath
        script = fakeCli()
        ClaudePreferences.executablePath = script.absolutePath
        ClaudePreferences.turnSpend = false
    }

    override fun tearDown() {
        try {
            val hub = ClaudeSessionHub.getInstance(project)
            runCatching { hub.closeSession(tab) }
            joined.forEach(hub::detach)
            ClaudePreferences.executablePath = executableBefore
            ClaudePreferences.turnSpend = false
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
                    "if \"%~1\"==\"--help\" (echo --input-format --prompt-suggestions& exit /b 0)",
                    "findstr \"^\" >nul",
                ).joinToString("\r\n", postfix = "\r\n"),
            )
        }
    } else {
        File.createTempFile("fake-claude", ".sh").apply {
            writeText("#!/bin/sh\n[ \"\$1\" = \"--help\" ] && echo --input-format --prompt-suggestions && exit 0\nexec cat > /dev/null\n")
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
        val (hub, recorder) = join("desk")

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
        val (_, late) = join("phone")
        assertEquals(listOf("prompt", "fresh", "prompt", "continued"), kinds(late))
    }

    private fun join(name: String): Pair<ClaudeSessionHub, Recorder> {
        val recorder = Recorder("$name-$tab").also { joined += it.id }
        val hub = ClaudeSessionHub.getInstance(project).also {
            it.register(recorder)
            it.attach(recorder.id)
        }
        return hub to recorder
    }

    /** What the results of this tab said about guesses, in order. */
    private fun guesses(recorder: Recorder): List<Boolean> = recorder.received
        .filter { it.contains("\"sessionId\":\"$tab\"") && it.contains("\"type\":\"result\"") }
        .map { it.contains("\"suggestions\":true") }

    private fun turn(hub: ClaudeSessionHub, text: String) {
        hub.prompt(tab, text)
        val session = hub.conversations.conversation(tab)!!
        session.heard("""{"type":"system","subtype":"init","session_id":"conv-$tab","model":"claude-opus-5-6"}""" + "\n")
        session.heard("""{"type":"result","subtype":"success","is_error":false,"result":"done","duration_ms":10}""" + "\n")
    }

    /** A guess at the next message is counted into the totals unnamed: with the figures shown there is none. */
    fun testTheNextStartAsksForNoGuessesOnceTheFiguresAreShown() {
        val (hub, recorder) = join("guess")
        turn(hub, "first")

        // Flipped under a live process, which keeps what it was started with - and says so through /clear, after which
        // the journal holds nothing of how it was started.
        ClaudePreferences.turnSpend = true
        hub.conversations.conversation(tab)!!.heard("""{"type":"conversation_reset"}""" + "\n")
        turn(hub, "second")
        assertEquals(listOf(true, true), guesses(recorder))
        assertEquals(listOf(true), guesses(join("late").second))

        assertTrue(hub.conversations.sleep(tab) { true })
        turn(hub, "third")
        assertEquals(listOf(true, true, false), guesses(recorder))
    }

    fun testASideQuestionIsSaidToEverybody() {
        val (hub, recorder) = join("aside")
        val said = { heard: Recorder ->
            heard.received.count { it.contains("\"type\":\"spentAside\"") && it.contains("\"sessionId\":\"$tab\"") }
        }
        turn(hub, "first")

        // The process went away: its totals went with it.
        hub.noteAsideSpent(tab, SideQuestion.Answer.Failed(SideQuestion.Reason.ENDED, ""))
        assertEquals(0, said(recorder))

        hub.noteAsideSpent(tab, SideQuestion.Answer.Answered("yes", null))
        // Cancelled counts too: the conversation had been sent by then. And so does one that ends during a turn.
        hub.prompt(tab, "second")
        hub.noteAsideSpent(tab, SideQuestion.Answer.Cancelled)
        assertEquals(2, said(recorder))
        assertEquals(2, said(join("late").second))

        // An answer that comes as the tab closes must not give it a journal again.
        hub.closeSession(tab)
        hub.noteAsideSpent(tab, SideQuestion.Answer.Cancelled)
        assertEquals(2, said(recorder))
    }

    /** The CLI counts a side question before it answers it: a turn that ends in between already has it in its totals. */
    fun testATurnThatEndsBeforeItsSideQuestionIsAnsweredIsWarnedOf() {
        val (hub, recorder) = join("unanswered")
        turn(hub, "first")
        hub.askAside(recorder.id, "", tab, "aside-1", "what is this?", emptyList())
        turn(hub, "second")

        val order = recorder.received.filter { it.contains("\"sessionId\":\"$tab\"") }.mapNotNull { message ->
            when {
                message.contains("\"type\":\"spentAside\"") -> "aside"
                message.contains("\"type\":\"result\"") -> "result"
                else -> null
            }
        }
        assertEquals(listOf("result", "aside", "result"), order)
    }
}
