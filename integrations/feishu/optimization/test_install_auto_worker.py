import importlib.util
import json
from pathlib import Path
import plistlib
import tempfile
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location("installer", Path(__file__).with_name("install-auto-worker.py"))
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)


class InstallerTest(unittest.TestCase):
    def test_worker_uses_connector_data_directory_relative_to_launch_directory(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            env_file = root/"connector.env"
            env_file.write_text("OSBORN_FEISHU_AUTO_OPTIMIZE=true\n")
            connector = dict(WorkingDirectory=str(root), ProgramArguments=["node", "--env-file="+str(env_file)])
            (root/(installer.CONNECTOR+".plist")).write_bytes(plistlib.dumps(connector))
            env = dict(FEISHU_DATA_DIR="private", FEISHU_LLM_BASE_URL="http://localhost:11434/v1", FEISHU_LLM_MODEL="local")
            with patch.multiple(installer, ROOT=root, AGENTS=root), patch("sys.argv", ["installer"]), \
                    patch.object(installer, "control", return_value=0), patch("subprocess.run"), \
                    patch("subprocess.check_output", return_value=json.dumps(env)):
                installer.main()
            settings = json.loads((root/"build/feishu-optimization/auto/settings.json").read_text())
            self.assertEqual(settings["dataDir"], str(root/"private"))
            self.assertEqual(settings["liveQueuePath"], str(root/"private/feishu-workflow.sqlite"))
            self.assertTrue(settings["apply"])
