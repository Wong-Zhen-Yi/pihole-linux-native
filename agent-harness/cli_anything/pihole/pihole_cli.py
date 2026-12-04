"""Click commands and interactive shell for Pi-hole snapshots."""

import json
import os
from pathlib import Path
import shlex
import sys

import click

from cli_anything.pihole.core import gravity as inventory
from cli_anything.pihole.utils import pihole_backend
from cli_anything.pihole.utils.repl_skin import ReplSkin


@click.group(invoke_without_command=True)
@click.option("--json", "as_json", is_flag=True, help="Print command results as JSON.")
@click.option("--database", type=click.Path(path_type=Path), help="Standalone gravity database snapshot.")
@click.pass_context
def cli(ctx, as_json, database):
    """Inspect Pi-hole v6 gravity snapshots with the local FTL binary."""
    ctx.ensure_object(dict)
    ctx.obj.update(as_json=as_json, database=database)
    if ctx.invoked_subcommand is None:
        ctx.invoke(repl)


@cli.command("version")
@click.pass_context
def backend_version(ctx):
    """Print the local FTL version."""
    try:
        version = pihole_backend.version()
    except RuntimeError as exc:
        raise click.ClickException(str(exc)) from exc
    click.echo(json.dumps({"ftl_version": version}) if ctx.obj["as_json"] else version)


@cli.group()
def gravity():
    """Inspect stored gravity rows."""


def _inspect(ctx, operation, *args):
    database = ctx.obj["database"]
    if database is None:
        raise click.UsageError("Pass --database PATH before the gravity command.")
    try:
        return operation(database, *args)
    except (RuntimeError, OSError, ValueError) as exc:
        raise click.ClickException(str(exc)) from exc


@gravity.command()
@click.pass_context
def summary(ctx):
    """Report the schema version and stored row counts."""
    data = _inspect(ctx, inventory.summary)
    if ctx.obj["as_json"]:
        click.echo(json.dumps(data))
    else:
        for key, value in data.items():
            click.echo(f"{key.replace('_', ' ').capitalize()}: {value}")


@gravity.command()
@click.argument("domain")
@click.pass_context
def lookup(ctx, domain):
    """Find exact rules and list membership for DOMAIN."""
    data = _inspect(ctx, inventory.lookup, domain)
    if ctx.obj["as_json"]:
        click.echo(json.dumps(data))
        return
    click.echo(data["domain"])
    if not data["matches"]:
        click.echo("  No exact matches.")
    for match in data["matches"]:
        enabled = "enabled" if match["enabled"] else "disabled"
        click.echo(f"  {match['source']} #{match['source_id']} ({enabled})")


@cli.command()
@click.pass_context
def repl(ctx):
    """Run commands interactively. Type exit or press Ctrl-D to quit."""
    if ctx.obj.get("in_repl"):
        raise click.UsageError("Already in the REPL.")
    if ctx.obj["as_json"]:
        raise click.UsageError("Use --json on individual commands inside the REPL.")

    skin = ReplSkin("pihole", version="0.1.0", history_file=os.devnull)
    skin.print_banner()
    session = skin.create_prompt_session() if sys.stdin.isatty() else None
    while True:
        try:
            args = shlex.split(skin.get_input(session))
            if args in (["exit"], ["quit"]):
                break
            if args == ["help"]:
                skin.help({
                    "version": "Print the FTL version.",
                    "gravity summary": "Count stored gravity rows.",
                    "gravity lookup DOMAIN": "Find exact stored matches.",
                    "--help": "Show options and commands.",
                    "exit": "Quit the REPL.",
                })
            elif args:
                cli.main(
                    args,
                    prog_name=ctx.find_root().info_name,
                    standalone_mode=False,
                    obj={"in_repl": True},
                    default_map={"database": ctx.obj["database"]},
                )
        except EOFError:
            break
        except (KeyboardInterrupt, click.Abort):
            continue
        except (click.ClickException, ValueError) as exc:
            skin.error(exc.format_message() if isinstance(exc, click.ClickException) else str(exc))
    skin.print_goodbye()
