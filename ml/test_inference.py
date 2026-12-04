import base64
import io
import json
import unittest
from pathlib import Path
from PIL import Image
from infer import infer, load_model

class InferenceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model, cls.provenance = load_model()
    def test_three_real_plant_fixtures(self):
        for fixture in json.loads(Path('ml/fixtures/sources.json').read_text()):
            with self.subTest(fixture=fixture['expectedClass']):
                output = infer(self.model,base64.b64encode(Path(fixture['file']).read_bytes()).decode())
                self.assertEqual(output['classCount'],38)
                self.assertAlmostEqual(output['scoreSum'],1,places=5)
                self.assertEqual(output['top'][0]['classId'],fixture['expectedClass'])
    def test_invalid_image_rejected(self):
        for encoded in ['not base64',base64.b64encode(b'not an image').decode()]:
            with self.subTest(encoded=encoded), self.assertRaises(Exception): infer(self.model,encoded)
    def test_blank_image_is_not_evidence_of_supported_input(self):
        # Serving rejects low-information images before model inference. This
        # gate does not establish rejection accuracy for ordinary unrelated photos.
        buffer=io.BytesIO();Image.new('RGB',(64,64),'white').save(buffer,format='PNG')
        output=infer(self.model,base64.b64encode(buffer.getvalue()).decode())
        self.assertTrue(output['unsupported'])
        self.assertEqual(output['top'],[])
        self.assertEqual(output['scoreSum'],0)
        self.assertEqual(output['classCount'],38)
        self.assertEqual(output['_timings']['inferenceMs'],0)

if __name__=='__main__': unittest.main()
