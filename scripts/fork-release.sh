#!/usr/bin/env bash
#
# Builds an installable plugin zip from the checkout you run it in, for testing it in your own IDE.
#
#   ./scripts/fork-release.sh            -> version <gradle.properties version>-fork.<commit>
#   ./scripts/fork-release.sh 0.13.68-x  -> that exact version
#
# On a branch that does not carry this script (a PR branch made from upstream/main), run main's copy:
#
#   release=$(git show main:scripts/fork-release.sh) && bash -c "$release" fork-release
#
# It builds the checkout of the current directory, not the one the script came from. Reading the script
# first means a failed `git show` stops there, instead of bash running nothing and reporting success.
#
# Install the result: Settings -> Plugins -> gear icon -> Install Plugin from Disk.
#
# Linux / WSL (JDK 21+, Node and pnpm installed): the regular `gradlew buildPlugin`.
# Windows (Git Bash): Gradle cannot start `pnpm` there (it is a .cmd shim) and the interface's build
# script ends in a POSIX `! grep`, which cmd does not understand. So the interface is built here, with its
# own build script run through bash, and Gradle is told to skip those two tasks.
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
cd "$root"

base="$(sed -n 's/^version *= *//p' gradle.properties | tr -d '\r')"
if [ -z "$base" ]; then
    echo "No version in gradle.properties." >&2
    exit 1
fi

version="${1:-$base-fork.$(git rev-parse --short HEAD)}"

case "$(uname -s)" in
    MINGW* | MSYS* | CYGWIN*) windows=true ;;
    *) windows=false ;;
esac

# Gradle needs a JDK to start. On Windows, fall back to the one bundled with a JetBrains IDE.
if [ -z "${JAVA_HOME:-}" ] && ! command -v java > /dev/null; then
    if [ "$windows" = true ]; then
        for jbr in "/c/Program Files/JetBrains"/*/jbr; do
            if [ -x "$jbr/bin/java.exe" ]; then
                export JAVA_HOME="$jbr"
                break
            fi
        done
    fi

    if [ -z "${JAVA_HOME:-}" ]; then
        echo "No JDK found: set JAVA_HOME to a JDK 21 or newer." >&2
        exit 1
    fi
fi

if [ -n "${JAVA_HOME:-}" ] && ! "$JAVA_HOME/bin/java" -version > /dev/null 2>&1; then
    echo "JAVA_HOME ($JAVA_HOME) does not hold a working java." >&2
    exit 1
fi

if [ "$windows" = true ]; then
    # A filtered install can leave a lockfile in webview/ that the repository does not track. Removed on
    # any exit, a failed install included - but only if it was not there before.
    if [ ! -e webview/pnpm-lock.yaml ]; then
        trap 'rm -f "$root/webview/pnpm-lock.yaml"' EXIT
    fi

    pnpm install --filter ./webview

    # The interface's own build script, read from package.json so a change to it upstream is followed here.
    (
        cd webview

        build="$(node -p 'require("./package.json").scripts.build || ""')"
        if [ -z "$build" ]; then
            echo "No build script in webview/package.json." >&2
            exit 1
        fi

        # Gradle skips its own interface tasks below, so a stale dist must not be able to stand in for this one.
        rm -rf dist
        PATH="$PWD/node_modules/.bin:$PATH" bash -c "$build"

        if [ ! -s dist/index.html ]; then
            echo "The interface build left no dist/index.html." >&2
            exit 1
        fi
    )

    ./gradlew buildPlugin -Pversion="$version" -x installWebview -x buildWebview
else
    ./gradlew buildPlugin -Pversion="$version"
fi

zip="build/distributions/amazing-claude-code-$version.zip"

if [ ! -f "$zip" ]; then
    echo "The build finished but $zip is missing." >&2
    exit 1
fi

echo
echo "Plugin ready: $root/$zip"
