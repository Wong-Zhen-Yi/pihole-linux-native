from setuptools import find_namespace_packages, setup

setup(
    name="cli-anything-pihole",
    version="0.1.0",
    packages=find_namespace_packages(
        include=["cli_anything.*"], exclude=["cli_anything.pihole.tests"]
    ),
    package_data={
        "cli_anything.pihole": ["README.md", "skills/*.md", "utils/LICENSE.repl_skin"]
    },
    install_requires=["click>=8", "idna>=3.7", "prompt-toolkit>=3"],
    python_requires=">=3.10",
    entry_points={
        "console_scripts": [
            "cli-anything-pihole=cli_anything.pihole.pihole_cli:cli",
        ],
    },
)
